import argparse
import logging
import re
import time
import unicodedata
import httpx

OVERPASS = "https://overpass-api.de/api/interpreter"
# Thứ tự ưu tiên; retry lần lượt khi mirror trước lỗi/quá tải.
# - overpass-api.de thường trả 502 "at capacity" giờ cao điểm; lz4/z cùng
#   cluster nhưng queue khác, đã test chạy được khi endpoint chính bận.
# - openstreetmap.fr là mirror độc lập, phản hồi nhanh (test 2026-12).
# - maps.mail.ru: 504 với cả query nhỏ (bỏ 2026-12).
# - overpass.nchc.org.tw: DNS chết từ Render (bỏ 2026-12).
# - kumi.systems: 504/non-JSON liên tục (bỏ 2026-12).
# - private.coffee: community fallback cuối.
OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://z.overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
NOMINATIM = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "wc-finder/0.1"
AREA_OFFSET = 3600000000
DEDUP_RADIUS_M = 30
# Shop POIs that usually have customer-accessible toilets in VN:
# convenience: chỉ chuỗi lớn (Circle K, GS25, FamilyMart, WinMart/WinMart+, Ministop),
# không lấy tạp hoá/cửa hàng tiện lợi khác.
# supermarket (siêu thị), mall (TTTM).
SHOP_TOILET_TYPE_MAP = {
    "convenience": "CONVENIENCE_STORE",
    "supermarket": "SUPERMARKET",
    "mall": "MALL",
}
SHOP_VALUES = tuple(SHOP_TOILET_TYPE_MAP.keys())
CONVENIENCE_BRAND_RE = r"Circle[\s-]?K|GS25|Family\s?Mart|WinMart\+?|Ministop"
_CONVENIENCE_KEYS = ("circle k", "circlek", "gs25", "familymart", "family mart", "winmart", "ministop")


def _is_allowed_convenience(tags: dict) -> bool:
    hay = " ".join(
        (tags.get(k) or "").strip()
        for k in ("brand", "brand:en", "name", "name:en", "operator")
    ).lower()
    return any(k in hay for k in _CONVENIENCE_KEYS)
# Overpass QL bbox order: south,west,north,east = lat_min,lon_min,lat_max,lon_max.
# Default covers Ho Chi Minh City metro: lat 10.3-11.2, lon 106.3-107.1.
DEFAULT_BBOX = "10.3,106.3,11.2,107.1"

log = logging.getLogger("osm_import")


def _yn(v) -> bool | None:
    if v == "yes":
        return True
    if v == "no":
        return False
    return None


def _fold(value: str) -> str:
    s = (value or "").strip().lower().replace("đ", "d")
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", s).strip()


_WARD_PREFIXES = ("phuong ", "xa ", "thi tran ", "ward ", "commune ")


def _is_ward_name(value: str) -> bool:
    low = _fold(value)
    return low == "phuong" or low == "xa" or low.startswith(_WARD_PREFIXES)


def extract_ward(*candidates) -> str | None:
    vals = []
    for c in candidates:
        if isinstance(c, str):
            v = c.strip()
            if v and v not in vals:
                vals.append(v)
    for v in vals:
        if _is_ward_name(v):
            return v[:255]
    return vals[0][:255] if vals else None


def _collect_landmarks(*values) -> str | None:
    seen: set[str] = set()
    out: list[str] = []
    for value in values:
        if not value:
            continue
        if isinstance(value, str):
            raw_items = re.split(r"[\n,;]+", value)
        elif isinstance(value, (list, tuple, set)):
            raw_items = []
            for x in value:
                if isinstance(x, str):
                    raw_items.extend(re.split(r"[\n,;]+", x))
                elif isinstance(x, dict):
                    raw_items.append(str(x.get("name") or x.get("ten") or ""))
        elif isinstance(value, dict):
            raw_items = [str(value.get("name") or value.get("ten") or "")]
        else:
            continue
        for raw in raw_items:
            item = str(raw).strip()
            if not item:
                continue
            key = item.lower()
            if key in seen:
                continue
            seen.add(key)
            out.append(item)
    joined = ", ".join(out)
    return joined[:2000] or None


def build_address(tags: dict) -> str | None:
    """Build human-readable address from OSM addr:* tags. Pure function."""
    full = (tags.get("addr:full") or "").strip()
    if full:
        return full
    parts: list[str] = []
    house = (tags.get("addr:housenumber") or "").strip()
    street = (tags.get("addr:street") or "").strip()
    if house and street:
        parts.append(f"{house} {street}")
    elif street:
        parts.append(street)
    elif house:
        parts.append(house)
    for key in ("addr:ward", "addr:suburb", "addr:district", "addr:city",
                "addr:province", "addr:postcode"):
        v = (tags.get(key) or "").strip()
        if v and v not in parts:
            parts.append(v)
    return ", ".join(parts) if parts else None


def fallback_name(tags: dict, address: str | None) -> str:
    """Name fallback chain so synced toilets rarely have NULL name."""
    for key in ("name", "name:vi", "name:en", "operator", "brand", "description"):
        v = (tags.get(key) or "").strip()
        if v:
            return v[:255]
    if address:
        short = address.split(",")[0].strip()
        if short:
            return f"WC {short}"[:255]
    # Không nhét toạ độ thô vào tên: UI sẽ hiện "(10.7679, 106.6890)".
    return "Nhà vệ sinh công cộng"


def parse_opening_hours(opening_hours: str | None) -> tuple[str | None, str | None]:
    """Parse OSM opening_hours -> (opening_time, closing_time) HH:MM.
    Hỗ trợ "24/7" và range đơn "HH:MM-HH:MM" (kể cả qua đêm). Không parse
    được thì trả (None, None) nhưng vẫn giữ opening_hours gốc."""
    if not opening_hours:
        return (None, None)
    oh = str(opening_hours).strip()
    low = oh.lower()
    if low in ("24/7", "24h", "24 hours", "open"):
        return ("00:00", "23:59")
    if low in ("closed", "off", "no"):
        return (None, None)
    m = re.match(r"^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$", low)
    if not m and ";" not in low:
        # "Mo-Su 07:00-23:00" / "Tu-Th 08:00-11:30": 1 range duy nhất kèm
        # tiền tố ngày -> lấy giờ từ range đó.
        m = re.search(r"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})", low)
    if not m:
        return (None, None)
    h1, m1, h2, m2 = (int(g) for g in m.groups())
    if not (0 <= h1 <= 23 and 0 <= h2 <= 23 and 0 <= m1 <= 59 and 0 <= m2 <= 59):
        return (None, None)
    return (f"{h1:02d}:{m1:02d}", f"{h2:02d}:{m2:02d}")


def map_tags(tags: dict) -> dict:
    if tags.get("male") == "yes" and tags.get("female") == "yes":
        gender = "unisex"
    elif tags.get("female") == "yes":
        gender = "female"
    elif tags.get("male") == "yes":
        gender = "male"
    else:
        gender = tags.get("gender")
        if gender == "neutral":
            gender = "unisex"
    opening_hours = tags.get("opening_hours")
    is_open_24h = True if opening_hours == "24/7" else None
    opening_time, closing_time = parse_opening_hours(opening_hours)
    access = (tags.get("access") or "").strip().lower()
    toilet_type = None
    if access in ("customers", "private", "permit", "employees"):
        toilet_type = "PRIVATE"
    elif access in ("public", "yes"):
        toilet_type = "PUBLIC"
    # Shop POIs override access-based type: they are WC candidates
    # inside stores/malls (Circle K, GS25, WinMart+, siêu thị, TTTM...).
    shop = (tags.get("shop") or "").strip().lower()
    if shop in SHOP_TOILET_TYPE_MAP:
        if shop == "convenience" and not _is_allowed_convenience(tags):
            toilet_type = None
        else:
            toilet_type = SHOP_TOILET_TYPE_MAP[shop]
    # Trạm xăng (amenity=fuel) gần như luôn có WC cho khách.
    if (tags.get("amenity") or "").strip().lower() == "fuel":
        toilet_type = "GAS_STATION"
    return {
        "is_free": tags.get("fee") == "no" if "fee" in tags else None,
        "wheelchair": _yn(tags.get("wheelchair")) if "wheelchair" in tags else None,
        "baby_changing": _yn(tags.get("baby_changing") or tags.get("changing_table") or tags.get("changing_table:location")),
        "bidet": _yn(tags.get("bidet") or tags.get("toilet:bidet")),
        "shower": _yn(tags.get("shower")),
        "opening_hours": opening_hours,
        "opening_time": opening_time,
        "closing_time": closing_time,
        "is_open_24h": is_open_24h,
        "toilet_type": toilet_type,
        "name": (tags.get("name") or "").strip() or None,
        "operator": (tags.get("operator") or "").strip() or None,
        "address": build_address(tags),
        "ward": extract_ward(
            tags.get("addr:ward"), tags.get("addr:suburb"), tags.get("addr:district")),
        "landmarks": _collect_landmarks(
            tags.get("landmark"), tags.get("nearest_landmark"),
            tags.get("landmarks"), tags.get("tourism")),
        "gender": gender,
    }


def is_allowed_convenience_element(element: dict) -> bool:
    tags = (element.get("tags") or {}) if isinstance(element, dict) else {}
    if (tags.get("shop") or "").strip().lower() != "convenience":
        return True
    return _is_allowed_convenience(tags)


def build_upsert_record(element: dict) -> dict:
    """Pure function: OSM element -> toilet upsert record. No network/DB."""
    el_type = element.get("type", "node")
    el_id = element.get("id")
    tags = element.get("tags", {}) or {}
    mapped = map_tags(tags)
    lat = element.get("lat")
    lon = element.get("lon")
    # ways/relations come back with center when queried with `out center`
    if lat is None or lon is None:
        center = element.get("center") or {}
        lat = center.get("lat")
        lon = center.get("lon")
    name = mapped.get("name") or fallback_name(tags, mapped.get("address"))
    return {
        "name": name,
        "address": mapped.get("address"),
        "ward": mapped.get("ward"),
        "landmarks": mapped.get("landmarks"),
        "operator": mapped.get("operator"),
        "latitude": lat,
        "longitude": lon,
        "is_free": mapped.get("is_free"),
        "wheelchair": mapped.get("wheelchair"),
        "baby_changing": mapped.get("baby_changing"),
        "bidet": mapped.get("bidet"),
        "shower": mapped.get("shower"),
        "opening_hours": mapped.get("opening_hours"),
        "opening_time": mapped.get("opening_time"),
        "closing_time": mapped.get("closing_time"),
        "is_open_24h": mapped.get("is_open_24h"),
        "toilet_type": mapped.get("toilet_type"),
        "gender": mapped.get("gender"),
        "source": "OSM",
        "source_id": f"{el_type}/{el_id}",
    }


def resolve_area_id(results: list) -> int | None:
    """Pure function: Nominatim results -> Overpass area id. Prefers relation."""
    if not results:
        return None
    picked = None
    for r in results:
        if r.get("osm_type") == "relation":
            picked = r
            break
    if picked is None:
        picked = results[0]
    try:
        osm_id = int(picked.get("osm_id"))
    except (TypeError, ValueError):
        return None
    return AREA_OFFSET + osm_id


def geocode_city(city: str) -> dict:
    """City name -> {area_id, display_name, lat, lon}. Raises ValueError if not found."""
    time.sleep(1)  # Nominatim usage policy: max 1 req/s
    resp = httpx.get(
        NOMINATIM,
        params={"q": city, "format": "jsonv2", "limit": 5, "addressdetails": 0},
        headers={"User-Agent": USER_AGENT},
        timeout=30,
    )
    resp.raise_for_status()
    results = resp.json()
    area_id = resolve_area_id(results if isinstance(results, list) else [])
    if area_id is None:
        raise ValueError(f"city not found: {city}")
    # Prefer the picked relation for display coords when possible
    picked = next((r for r in results if r.get("osm_type") == "relation"), results[0])
    return {
        "area_id": area_id,
        "display_name": picked.get("display_name"),
        "lat": float(picked.get("lat")) if picked.get("lat") else None,
        "lon": float(picked.get("lon")) if picked.get("lon") else None,
    }


def build_area_query(area_id: int, only: str = "all") -> str:
    """Overpass area query. only: all | fuel | toilets."""
    parts: list[str] = []
    if only in ("all", "toilets"):
        parts += [
            'node["amenity"="toilets"](area.a);',
            'way["amenity"="toilets"](area.a);',
            'relation["amenity"="toilets"](area.a);',
        ]
    if only in ("all", "fuel"):
        parts += [
            'node["amenity"="fuel"](area.a);',
            'way["amenity"="fuel"](area.a);',
            'relation["amenity"="fuel"](area.a);',
        ]
    if only == "all":
        for v in SHOP_VALUES:
            if v == "convenience":
                parts += [
                    f'node["shop"="convenience"]["name"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
                    f'way["shop"="convenience"]["name"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
                    f'relation["shop"="convenience"]["name"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
                    f'node["shop"="convenience"]["brand"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
                    f'way["shop"="convenience"]["brand"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
                    f'relation["shop"="convenience"]["brand"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
                ]
            else:
                parts += [
                    f'node["shop"="{v}"](area.a);',
                    f'way["shop"="{v}"](area.a);',
                    f'relation["shop"="{v}"](area.a);',
                ]
        # Giao shop tiện lợi có thuộc tính toilets=yes (WC cho khách).
        parts += [
            f'node["shop"="convenience"]["toilets"="yes"]["name"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
            f'way["shop"="convenience"]["toilets"="yes"]["name"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
            f'relation["shop"="convenience"]["toilets"="yes"]["name"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
            f'node["shop"="convenience"]["toilets"="yes"]["brand"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
            f'way["shop"="convenience"]["toilets"="yes"]["brand"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
            f'relation["shop"="convenience"]["toilets"="yes"]["brand"~"{CONVENIENCE_BRAND_RE}",i](area.a);',
        ]
    return (
        f"[out:json][timeout:90];area({area_id})->.a;"
        f"({''.join(parts)});out center;"
    )


def _post_overpass(query: str, timeout: int) -> dict:
    """POST to Overpass with required User-Agent. Retries mirrors on 5xx. Raises on failure."""
    last_err: Exception | None = None
    for url in OVERPASS_MIRRORS:
        try:
            resp = httpx.post(
                url, data={"data": query}, headers={"User-Agent": USER_AGENT}, timeout=timeout
            )
            if resp.status_code != 200:
                last_err = RuntimeError(f"Overpass HTTP {resp.status_code}: {resp.text[:300]}")
                log.warning("%s (mirror %s, fail-soft retry)", last_err, url)
                continue
            data = resp.json()
            if not isinstance(data, dict) or "elements" not in data:
                last_err = RuntimeError(f"Overpass bad payload from {url}: {str(data)[:200]}")
                log.warning("%s (fail-soft retry)", last_err)
                continue
            return data
        except Exception as e:
            last_err = e
            log.warning("Overpass request failed (%s, fail-soft retry): %s", url, e)
            time.sleep(2)
            continue
    raise RuntimeError(f"All Overpass mirrors failed: {last_err}")


def build_bbox_query(bbox: str, only: str = "all") -> str:
    """Overpass bbox query. only: all | fuel | toilets."""
    parts: list[str] = []
    if only in ("all", "toilets"):
        parts += [
            f"node[amenity=toilets]({bbox});",
            f"way[amenity=toilets]({bbox});",
            f"relation[amenity=toilets]({bbox});",
        ]
    if only in ("all", "fuel"):
        parts += [
            f"node[amenity=fuel]({bbox});",
            f"way[amenity=fuel]({bbox});",
            f"relation[amenity=fuel]({bbox});",
        ]
    if only == "all":
        for v in SHOP_VALUES:
            if v == "convenience":
                parts += [
                    f'node["shop"="convenience"]["name"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
                    f'way["shop"="convenience"]["name"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
                    f'relation["shop"="convenience"]["name"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
                    f'node["shop"="convenience"]["brand"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
                    f'way["shop"="convenience"]["brand"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
                    f'relation["shop"="convenience"]["brand"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
                ]
            else:
                parts += [
                    f"node[shop={v}]({bbox});",
                    f"way[shop={v}]({bbox});",
                    f"relation[shop={v}]({bbox});",
                ]
        # Giao shop tiện lợi có thuộc tính toilets=yes (WC cho khách).
        parts += [
            f'node["shop"="convenience"]["toilets"="yes"]["name"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
            f'way["shop"="convenience"]["toilets"="yes"]["name"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
            f'relation["shop"="convenience"]["toilets"="yes"]["name"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
            f'node["shop"="convenience"]["toilets"="yes"]["brand"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
            f'way["shop"="convenience"]["toilets"="yes"]["brand"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
            f'relation["shop"="convenience"]["toilets"="yes"]["brand"~"{CONVENIENCE_BRAND_RE}",i]({bbox});',
        ]
    return f"[out:json][timeout:180];({''.join(parts)});out center;"


def fetch(bbox: str, only: str = "all"):
    return _post_overpass(build_bbox_query(bbox, only=only), 180)


def fetch_by_area(area_id: int, only: str = "all"):
    q = build_area_query(area_id, only=only)
    return _post_overpass(q, 90)


def _truthy(v) -> bool | None:
    if v is True:
        return True
    if v is False:
        return False
    if isinstance(v, str):
        low = v.strip().lower()
        if low in ("yes", "true", "1", "free"):
            return True
        if low in ("no", "false", "0", "paid"):
            return False
    return None


def build_wcway_record(item: dict) -> dict:
    """Map 1 item từ file wcway JSON -> record toilet upsert."""
    name = (item.get("display_name") or item.get("name") or "").strip() or None
    lat = item.get("latitude")
    lon = item.get("longitude")
    opening_hours = item.get("opening_hours")
    opening_time, closing_time = parse_opening_hours(opening_hours)
    # File HCMC dùng access_rule, dump toàn quốc dùng access.
    access = (item.get("access_rule") or item.get("access") or "").strip().lower()
    fee_req = item.get("fee_required")
    is_free = None
    if fee_req is True:
        is_free = False
    elif fee_req is False:
        is_free = True
    elif access in ("public", "yes", "permissive"):
        is_free = True
    else:
        fee = str(item.get("fee") or "").strip().lower()
        if fee:
            is_free = fee == "no"

    wheelchair = _truthy(item.get("wheelchair"))
    baby_changing = _truthy(item.get("changing_table"))
    gender_vals = item.get("gender") or []
    if isinstance(gender_vals, str):
        gender_vals = [gender_vals]
    gv = {str(x).lower() for x in gender_vals}
    gender = None
    if "unisex" in gv or ("male" in gv and "female" in gv):
        gender = "unisex"
    elif "female" in gv:
        gender = "female"
    elif "male" in gv:
        gender = "male"

    toilet_type = "PUBLIC"
    if access in ("customers", "private", "permit", "employees"):
        toilet_type = "PRIVATE"

    address_parts = []
    sub = (item.get("subdistrict") or "").strip()
    dist = (item.get("district") or "").strip()
    # HCMC: city; dump toàn quốc: city_place / province.
    city = (item.get("city") or item.get("city_place") or item.get("province") or "").strip()
    for p in (sub, dist, city):
        if p and p not in address_parts:
            address_parts.append(p)
    address = ", ".join(address_parts) if address_parts else None
    ward = extract_ward(
        item.get("ward"), item.get("phuong"), item.get("phuong_xa"), dist, sub)
    landmarks = _collect_landmarks(
        item.get("nearest_landmark"), item.get("landmarks"),
        item.get("nearby_landmarks"), item.get("dia_diem_xung_quanh"),
        item.get("nearest_station"))

    source_id = item.get("id") or item.get("wcway_url")
    if not source_id and lat is not None and lon is not None:
        source_id = f"coord:{lat},{lon}"
    return {
        "name": name,
        "address": address,
        "ward": ward,
        "landmarks": landmarks,
        "operator": (item.get("operator") or None),
        "latitude": lat,
        "longitude": lon,
        "is_free": is_free,
        "wheelchair": wheelchair,
        "baby_changing": baby_changing,
        "bidet": None,
        "shower": None,
        "opening_hours": opening_hours,
        "opening_time": opening_time,
        "closing_time": closing_time,
        "is_open_24h": True if str(opening_hours or "").strip().lower() == "24/7" else None,
        "toilet_type": toilet_type,
        "gender": gender,
        "source": "WCWAY",
        "source_id": str(source_id) if source_id else None,
    }


def run_wcway_json(json_path: str) -> dict:
    """Đồng bộ toilet từ file JSON wcway (toilets[]). Fail-soft từng record."""
    import json
    from pathlib import Path
    from app.core.database import SessionLocal

    path = Path(json_path)
    if not path.exists():
        log.warning("wcway json not found: %s", path)
        return {"fetched": 0, "error": "file not found"}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        log.warning("wcway json load failed (fail-soft): %s", e)
        return {"fetched": 0, "error": str(e)}
    items = data.get("toilets", data) if isinstance(data, dict) else data
    if isinstance(data, dict) and isinstance(data.get("provinces"), list):
        # Dump toàn quốc: toilets lồng trong provinces[].toilets.
        items = [t for p in data["provinces"] for t in (p.get("toilets") or [])]
    if not isinstance(items, list):
        return {"fetched": 0, "error": "invalid json shape"}
    try:
        db = SessionLocal()
    except Exception as e:
        log.warning("DB unreachable, skip wcway import (fail-soft): %s", e)
        return {"fetched": len(items), "created": 0, "error": "db unreachable"}
    stats = {"fetched": len(items), "created": 0, "deduped": 0, "skipped": 0}
    try:
        for item in items:
            try:
                rec = build_wcway_record(item)
                res = upsert_record(db, rec)
                for k in ("created", "deduped", "skipped"):
                    if res.get(k):
                        stats[k] += 1
            except Exception as e:
                log.warning("wcway upsert failed (fail-soft): %s", e)
                continue
    finally:
        try:
            db.close()
        except Exception:
            pass
    log.info("wcway import done: %s", stats)
    return stats


def upsert_record(db, record: dict):
    from sqlalchemy import func
    from app.models.toilet import Toilet
    from app.repositories.toilet_repository import search_nearby

    if record.get("latitude") is None or record.get("longitude") is None:
        return {"skipped": True}
    lat, lng = record["latitude"], record["longitude"]
    existing = search_nearby(db, lat, lng, DEDUP_RADIUS_M, 5)
    if existing:
        try:
            import uuid as _uuid
            t = db.get(Toilet, _uuid.UUID(str(existing[0]["id"])))
            if t is not None:
                changed = False
                if record.get("ward") and not (getattr(t, "ward", None) or "").strip():
                    t.ward = record["ward"][:255]
                    changed = True
                if record.get("landmarks") and not (getattr(t, "landmarks", None) or "").strip():
                    t.landmarks = record["landmarks"][:2000]
                    changed = True
                if changed:
                    db.commit()
        except Exception:
            db.rollback()
        return {"deduped": True}
    t = Toilet(
        name=record.get("name"),
        address=record.get("address"),
        ward=record.get("ward"),
        landmarks=record.get("landmarks"),
        is_free=record.get("is_free"),
        wheelchair=record.get("wheelchair"),
        baby_changing=record.get("baby_changing"),
        bidet=record.get("bidet"),
        shower=record.get("shower"),
        opening_hours=record.get("opening_hours"),
        opening_time=record.get("opening_time"),
        closing_time=record.get("closing_time"),
        is_open_24h=record.get("is_open_24h"),
        toilet_type=record.get("toilet_type"),
        gender=record.get("gender"),
        source=record.get("source") or "OSM",
        source_id=record.get("source_id"),
        verification_status="UNVERIFIED",
        location=func.ST_GeogFromText(f"POINT({lng} {lat})"),
    )
    db.add(t)
    db.commit()
    return {"created": True}


def _upsert_elements(elements: list) -> dict:
    try:
        from app.core.database import SessionLocal
        db = SessionLocal()
    except Exception as e:
        log.warning("DB unreachable, skipping OSM upsert (fail-soft): %s", e)
        return {"fetched": len(elements), "upserted": 0, "error": "db unreachable"}
    stats = {"fetched": len(elements), "created": 0, "deduped": 0, "skipped": 0}
    try:
        for el in elements:
            try:
                if not is_allowed_convenience_element(el):
                    stats["skipped"] += 1
                    continue
                rec = build_upsert_record(el)
                res = upsert_record(db, rec)
                for k in ("created", "deduped", "skipped"):
                    if res.get(k):
                        stats[k] += 1
            except Exception as e:
                log.warning("upsert failed for element %s (fail-soft): %s", el.get("id"), e)
                continue
    finally:
        try:
            db.close()
        except Exception:
            pass
    log.info("OSM import done: %s", stats)
    return stats


def run(bbox: str, only: str = "all") -> dict:
    try:
        data = fetch(bbox, only=only)
    except Exception as e:
        log.warning("OSM fetch failed (fail-soft): %s", e)
        return {"fetched": 0, "error": str(e)}
    elements = data.get("elements", []) if isinstance(data, dict) else []
    return _upsert_elements(elements)


def run_by_city(city: str, only: str = "all") -> dict:
    try:
        geo = geocode_city(city)
    except Exception as e:
        log.warning("Geocode failed for %r (fail-soft): %s", city, e)
        return {"fetched": 0, "error": str(e)}
    try:
        data = fetch_by_area(geo["area_id"], only=only)
    except Exception as e:
        log.warning("OSM fetch by area failed (fail-soft): %s", e)
        return {"fetched": 0, "error": str(e), "city": city, "area_id": geo["area_id"]}
    elements = data.get("elements", []) if isinstance(data, dict) else []
    stats = _upsert_elements(elements)
    stats.update({"city": city, "area_id": geo["area_id"], "display_name": geo.get("display_name")})
    return stats


def run_provinces(only: str = "all", names: str | None = None,
                  delay_s: float = 2.0) -> dict:
    """Sync OSM lần lượt từng tỉnh/thành thay cho 1 bbox quốc gia.

    Overpass công cộng không nhận query cỡ quốc gia (502/timeout) nhưng
    chịu được bbox cấp tỉnh; chạy tuần tự + nghỉ giữa lượt để giữ tải nhẹ.
    Fail-soft từng tỉnh: một tỉnh lỗi không chặn các tỉnh sau.
    names: lọc theo tên (cách nhau dấu phẩy, không dấu cũng khớp);
    None = cả 34 tỉnh/thành hiện hành (province_bboxes.py).
    """
    from app.workers.province_bboxes import select

    provs = select(names)
    totals = {"provinces": len(provs), "fetched": 0, "created": 0,
              "deduped": 0, "failed": 0}
    if not provs:
        log.warning("OSM provinces: bộ lọc %r không khớp tỉnh nào", names)
        return totals
    for i, p in enumerate(provs, 1):
        log.info("OSM provinces %d/%d: %s bbox=%s",
                 i, len(provs), p["name"], p["bbox"])
        try:
            s = run(p["bbox"], only=only)
        except Exception as e:
            s = {"error": str(e)}
        if s.get("error"):
            totals["failed"] += 1
            log.warning("OSM provinces: %s lỗi (fail-soft): %s",
                        p["name"], s["error"])
        else:
            for k in ("fetched", "created", "deduped"):
                totals[k] += int(s.get(k) or 0)
        if i < len(provs):
            time.sleep(delay_s)
    log.info("OSM provinces done: %s", totals)
    return totals


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--bbox", default=None,
                    help="Overpass bbox as south,west,north,east (lat_min,lon_min,lat_max,lon_max)")
    g.add_argument("--city", default=None,
                    help='City name, e.g. --city "Ho Chi Minh City" (Overpass area filter)')
    g.add_argument("--wcway-json", default=None,
                    help="Đồng bộ từ file JSON wcway (field toilets[])")
    g.add_argument("--provinces", nargs="?", const="", default=None,
                    help="Sync lần lượt từng tỉnh/thành (34 đơn vị hiện hành). "
                         "Tùy chọn lọc theo tên: --provinces 'ho chi minh,nghe an'")
    ap.add_argument("--only", choices=["all", "fuel", "toilets"], default="all",
                    help="Chỉ sync 1 loại: fuel (trạm xăng), toilets, hoặc all (mặc định)")
    args = ap.parse_args()
    if args.wcway_json:
        print(run_wcway_json(args.wcway_json))
    elif args.provinces is not None:
        print(run_provinces(only=args.only, names=args.provinces or None))
    elif args.city:
        print(run_by_city(args.city, only=args.only))
    else:
        print(run(args.bbox or DEFAULT_BBOX, only=args.only))
