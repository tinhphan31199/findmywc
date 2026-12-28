"""Đồng bộ file crawl Google Maps (địa điểm + đánh giá + thảo luận + ảnh) vào DB.

Usage:
    python -m app.workers.google_maps_import              # file seed mặc định
    python -m app.workers.google_maps_import --json <path>
    python -m app.workers.fuel_retail_import              # job cây xăng + cửa hàng tiện lợi

Mapping (định dạng file: metadata + dia_diem[]):
- dia_diem[]      -> toilets. Ưu tiên khớp toilet đã có: source_id trùng
  (lần sync trước, hoặc hàng OSM cùng id node/way) -> hàng xóm <= 30m; chỉ
  tạo mới (source GOOGLE_MAPS) khi không khớp, hoặc khi toilet khớp đã bị
  địa điểm khác "nhận" trong cùng lượt (tránh gộp 2 địa điểm khác nhau vào
  1 toilet).
- loai            -> toilet_type (cay_xang -> GAS_STATION,
  cua_hang_tien_loi -> CONVENIENCE_STORE); file cũ không có loai thì fallback
  theo trang_thai (found/found_toilet_listing -> PUBLIC).
- trang_thai_dong_cua (dong_cua_vinh_vien / tam_dong_cua) hoặc gio_mo_cua
  chứa "closed" -> bỏ qua địa điểm (không tạo, không enrich toilet đã đóng).
- danh_gia_sao / so_luot_danh_gia -> toilets.rating / review_count
  (số tổng của Google, KHÔNG tính lại từ bình luận mẫu bên dưới).
- gio_mo_cua      -> opening_hours/opening_time/closing_time/is_open_24h
  (chuẩn hoá "24/7" hoặc "HH:MM-HH:MM"; dạng mô tả không parse được thì bỏ).
- binh_luan[]     -> reviews (user_id "google:<tên>", created_at ~ now -
  thời gian tương đối; bình luận không có số sao thì bỏ vì rating NOT NULL).
- link_anh        -> toilet_photos (ảnh địa điểm, giữ URL ngoài).
- link_anh_trong_binh_luan -> toilet_photos có review_id (ảnh thảo luận):
  gắn vào review đã import của địa điểm để hiện trong modal "Thảo luận";
  file không tách ảnh theo từng bình luận nên chia vòng theo thứ tự bình
  luận. Địa điểm không có bình luận hợp lệ nào thì ảnh vẫn lưu ở mức địa
  điểm (không gắn review_id).

Idempotent: toilet khớp theo source_id/khoảng cách, review theo
(user_id, nội dung), ảnh theo URL (+ chỉ gắn review_id khi đang NULL).
Fail-soft từng địa điểm.
"""
import argparse
import json
import logging
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

log = logging.getLogger("google_maps_import")

SEED_DIR = Path(__file__).resolve().parent.parent / "seeds"
DEFAULT_JSON = SEED_DIR / "nha-ve-sinh-viet-nam-link-anh-danh-gia.json"
# Cùng bán kính dedup của wcway/osm import.
MATCH_RADIUS_M = 30
SOURCE = "GOOGLE_MAPS"
REVIEW_USER_PREFIX = "google:"
DEFAULT_REVIEWER = "Khách"

_TIME = r"(\d{1,2})(?::(\d{2}))?\s*(am|pm)?"
_RANGE_RE = re.compile(
    _TIME + r"\s*(?:-|–|—|~|to|đến)\s*" + _TIME, re.I)
# Khoảng trắng giữa từ khoá và giờ bị giới hạn để không "vớ" nhầm con số
# của từ khoá khác phía sau (vd "Đã đóng cửa · Mở cửa lúc 07:00").
_GAP = r"(?:\s+soon)?[·:;,*\s]{0,6}"
_CLOSE_RE = re.compile(r"(?:closes|closing|until|đóng cửa(?:\s*lúc)?|đóng)\b" + _GAP + _TIME, re.I)
_OPEN_RE = re.compile(r"(?:opens|opening|mở cửa(?:\s*lúc)?|mở)\b" + _GAP + _TIME, re.I)
_24H_MARKERS = ("24/7", "24 hours", "24h", "24 giờ", "mở cả ngày", "open all day", "open 24")
_CLOSED_MARKERS = ("temporarily closed", "permanently closed", "tạm thời đóng cửa", "đóng cửa vĩnh viễn")


def _norm_hm(h: str, m: str | None, mer: str | None,
             other_h: int | None = None, other_mer: str | None = None) -> str | None:
    """1 mốc giờ -> "HH:MM" 24h. 24:00 -> 00:00 (hết ngày)."""
    hh, mm = int(h), int(m or 0)
    mer = (mer or "").lower()
    other_mer = (other_mer or "").lower()
    if hh == 24 and mm == 0:
        return "00:00"
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        return None
    if mer == "am":
        hh = 0 if hh == 12 else hh
    elif mer == "pm":
        hh = hh + 12 if hh < 12 else hh
    elif other_mer == "pm" and other_h is not None and hh < 12 and hh <= other_h:
        # "4:00–11:00 PM": vế trước không ghi AM/PM -> cùng buổi chiều.
        hh += 12
    return f"{hh:02d}:{mm:02d}"


def _mask(text: str, start: int, end: int) -> str:
    return text[:start] + " " * (end - start) + text[end:]


def parse_google_hours(text: str | None) -> dict:
    """Parse chuỗi giờ mở cửa kiểu Google (EN/VN) -> dict 4 field, thiếu thì None."""
    out = {"opening_hours": None, "opening_time": None, "closing_time": None,
           "is_open_24h": None}
    if not text:
        return out
    raw = str(text).strip()
    low = raw.lower()
    if any(m in low for m in _CLOSED_MARKERS):
        out["is_open_24h"] = False
        return out
    # Range tường minh ("06:40 AM-7 PM", "05:00-23:00") ưu tiên hơn marker
    # 24h: chuỗi kiểu "Mon-Fri 6:40 AM-7 PM; Sat-Sun Open 24 hours" không
    # phải mở 24/7 cả tuần.
    m = _RANGE_RE.search(raw)
    if m:
        h1, m1, mer1, h2, m2, mer2 = m.groups()
        end_h = int(h2)
        start = _norm_hm(h1, m1, mer1, other_h=end_h, other_mer=mer2)
        end = _norm_hm(h2, m2, mer2)
        if start and end:
            if start == "00:00" and end_h == 24:
                out.update(opening_hours="24/7", opening_time="00:00",
                           closing_time="23:59", is_open_24h=True)
                return out
            if start != end:
                out.update(opening_hours=f"{start}-{end}", opening_time=start,
                           closing_time=end, is_open_24h=False)
                return out
    if any(mk in low for mk in _24H_MARKERS):
        out.update(opening_hours="24/7", opening_time="00:00",
                   closing_time="23:59", is_open_24h=True)
        return out
    masked = raw
    mc = _CLOSE_RE.search(raw)
    if mc:
        h, mi, mer = mc.groups()
        closing = _norm_hm(h, mi, mer)
        if closing:
            out["closing_time"] = closing
            out["is_open_24h"] = False
            masked = _mask(raw, mc.start(), mc.end())
    mo = _OPEN_RE.search(masked)
    if mo:
        h, mi, mer = mo.groups()
        opening = _norm_hm(h, mi, mer)
        if opening:
            out["opening_time"] = opening
            out["is_open_24h"] = False
    return out


_REL_EN_RE = re.compile(r"(an?|one|\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago", re.I)
_REL_VI_RE = re.compile(r"(một|\d+)\s+(giây|phút|giờ|ngày|tuần|tháng|năm)\s+trước", re.I)
_UNIT_KW = {"second": {"seconds": 1}, "minute": {"minutes": 1}, "hour": {"hours": 1},
            "day": {"days": 1}, "week": {"days": 7}, "month": {"days": 30},
            "year": {"days": 365},
            "giây": {"seconds": 1}, "phút": {"minutes": 1}, "giờ": {"hours": 1},
            "ngày": {"days": 1}, "tuần": {"days": 7}, "tháng": {"days": 30},
            "năm": {"days": 365}}


def parse_relative_time(text: str | None, now: datetime | None = None) -> datetime | None:
    """"a month ago" / "3 tháng trước" -> mốc thời gian xấp xỉ. None nếu không rõ."""
    if not text:
        return None
    raw = str(text).strip()
    now = now or datetime.now(timezone.utc)
    for rx, word_units in ((_REL_EN_RE, False), (_REL_VI_RE, True)):
        m = rx.search(raw)
        if not m:
            continue
        n_raw, unit = m.groups()
        unit = unit.lower()
        if word_units:
            n = 1 if n_raw.lower() == "một" else int(n_raw)
        else:
            n = 1 if n_raw.lower() in ("a", "an", "one") else int(n_raw)
        try:
            return now - timedelta(**{k: n * v for k, v in _UNIT_KW[unit].items()})
        except (KeyError, ValueError):
            return None
    return None


def _address(item: dict) -> str | None:
    parts: list[str] = []
    for p in (item.get("dia_chi_google"), item.get("khu_vuc"), item.get("tinh_thanh")):
        p = (p or "").strip()
        if p and p not in parts:
            parts.append(p)
    return ", ".join(parts) if parts else None


def _ward(item: dict) -> str | None:
    for key in ("ward", "phuong", "phuong_xa", "khu_vuc"):
        v = (item.get(key) or "").strip()
        if v:
            return v[:255]
    return None


def _landmarks(item: dict) -> str | None:
    import re as _re
    seen: set[str] = set()
    out: list[str] = []
    for key in ("landmarks", "dia_diem_xung_quanh", "nearby_landmarks",
                "landmark", "nearest_landmark"):
        value = item.get(key)
        if not value:
            continue
        if isinstance(value, str):
            raw_items = _re.split(r"[\n,;]+", value)
        elif isinstance(value, (list, tuple, set)):
            raw_items = []
            for x in value:
                if isinstance(x, str):
                    raw_items.extend(_re.split(r"[\n,;]+", x))
                elif isinstance(x, dict):
                    raw_items.append(str(x.get("name") or x.get("ten") or ""))
        elif isinstance(value, dict):
            raw_items = [str(value.get("name") or value.get("ten") or "")]
        else:
            continue
        for raw in raw_items:
            s = str(raw).strip()
            if s and s.lower() not in seen:
                seen.add(s.lower())
                out.append(s)
    return ", ".join(out)[:2000] or None


_TOILET_TYPE_BY_STATUS = {"found": "PUBLIC", "found_toilet_listing": "PUBLIC"}
_LOAI_TOILET_TYPE = {
    "cay_xang": "GAS_STATION",
    "cua_hang_tien_loi": "CONVENIENCE_STORE",
}
_LOAI_LABEL = {
    "cay_xang": "Cây xăng",
    "cua_hang_tien_loi": "Cửa hàng tiện lợi",
}
_CLOSED_STATUSES = {"dong_cua_vinh_vien", "tam_dong_cua"}


def is_closed_item(item: dict) -> bool:
    """Địa điểm đóng cửa vĩnh viễn/tạm thời -> bỏ qua khi import."""
    if (item.get("trang_thai_dong_cua") or "").strip().lower() in _CLOSED_STATUSES:
        return True
    text = (item.get("gio_mo_cua") or "").lower()
    return any(m in text for m in _CLOSED_MARKERS)


def _toilet_type(item: dict) -> str | None:
    loai = (item.get("loai") or "").strip().lower()
    if loai in _LOAI_TOILET_TYPE:
        return _LOAI_TOILET_TYPE[loai]
    return _TOILET_TYPE_BY_STATUS.get((item.get("trang_thai") or "").strip())


def _name(item: dict) -> str | None:
    name = (item.get("ten") or "").strip()
    if not name:
        name = (item.get("ten_osm") or "").strip()
    if not name:
        brand = (item.get("thuong_hieu") or "").strip()
        label = _LOAI_LABEL.get((item.get("loai") or "").strip().lower())
        name = " ".join(p for p in (label, brand) if p)
    return name[:255] or None


def build_google_record(item: dict) -> dict:
    """Map 1 dia_diem -> record toilet (chưa gồm reviews/photos)."""
    hours = parse_google_hours(item.get("gio_mo_cua"))
    rating = item.get("danh_gia_sao")
    try:
        rating = round(float(rating), 2) if rating is not None else None
    except (TypeError, ValueError):
        rating = None
    count = item.get("so_luot_danh_gia")
    try:
        count = int(count) if count is not None else None
    except (TypeError, ValueError):
        count = None
    lat = (item.get("toa_do") or {}).get("lat")
    lng = (item.get("toa_do") or {}).get("lng")
    return {
        "name": _name(item),
        "address": _address(item),
        "ward": _ward(item),
        "landmarks": _landmarks(item),
        "latitude": lat,
        "longitude": lng,
        "rating": rating,
        "review_count": count,
        "toilet_type": _toilet_type(item),
        "source": SOURCE,
        "source_id": (item.get("id") or "").strip() or None,
        **hours,
    }


def _apply_hours(t, rec: dict) -> bool:
    """Ghi đè giờ mở cửa khi parse được; trả True nếu có thay đổi."""
    changed = False
    if rec["opening_hours"]:
        for f in ("opening_hours", "opening_time", "closing_time", "is_open_24h"):
            if getattr(t, f) != rec[f]:
                setattr(t, f, rec[f])
                changed = True
    else:
        if rec["opening_time"] and not t.opening_time:
            t.opening_time = rec["opening_time"]
            changed = True
        if rec["closing_time"] and not t.closing_time:
            t.closing_time = rec["closing_time"]
            changed = True
        if rec["is_open_24h"] is not None and t.is_open_24h != rec["is_open_24h"]:
            t.is_open_24h = rec["is_open_24h"]
            changed = True
    return changed


def _match_toilet(db, rec: dict, claimed: set):
    """Trả (toilet, cách khớp) hoặc (None, None) nếu cần tạo mới."""
    from sqlalchemy import select
    from app.models.toilet import Toilet
    from app.repositories.toilet_repository import search_nearby
    if rec["source_id"]:
        t = db.execute(select(Toilet).where(
            Toilet.source == SOURCE, Toilet.source_id == rec["source_id"]
        )).scalars().first()
        if t is not None:
            return t, "source_id"
        # Bộ data cây xăng/tiện lợi dùng id OSM (node/..., way/...) trùng
        # source_id của hàng OSM đã import -> enrich đúng toilet, tránh tạo
        # bản trùng cách 0m.
        t = db.execute(select(Toilet).where(
            Toilet.source == "OSM", Toilet.source_id == rec["source_id"]
        )).scalars().first()
        if t is not None and str(t.id) not in claimed:
            return t, "source_id"
    if rec["latitude"] is None or rec["longitude"] is None:
        return None, None
    cands = search_nearby(db, rec["latitude"], rec["longitude"], MATCH_RADIUS_M, 5)
    for c in cands:
        if str(c["id"]) in claimed:
            continue
        import uuid as _uuid
        t = db.get(Toilet, _uuid.UUID(str(c["id"])))
        # Hàng GOOGLE_MAPS chỉ khớp qua source_id ở trên; khớp gần đúng
        # sang hàng do lần sync trước tạo sẽ làm kết quả đổi giữa các
        # lần chạy (mất idempotent) và gộp nhầm 2 địa điểm.
        if t is not None and t.source != SOURCE:
            return t, "proximity"
    return None, None


def _import_reviews(db, toilet_id, item: dict, now: datetime, stats: dict) -> list:
    """Import binh_luan -> reviews; trả list review id theo thứ tự bình luận
    hợp lệ (để gắn ảnh thảo luận)."""
    from sqlalchemy import select
    from app.models.review import Review
    rows = db.execute(select(Review.id, Review.user_id, Review.comment).where(
        Review.toilet_id == toilet_id,
        Review.user_id.like(REVIEW_USER_PREFIX + "%"))).all()
    by_key = {(u, (c or "").strip()): rid for rid, u, c in rows}
    order: list = []
    pending: list = []
    for c in item.get("binh_luan") or []:
        if not isinstance(c, dict):
            continue
        sao = c.get("sao")
        if not isinstance(sao, int) or not (1 <= sao <= 5):
            stats["reviews_skipped"] += 1
            continue
        text = (c.get("noi_dung") or "").strip() or None
        if not text:
            stats["reviews_skipped"] += 1
            continue
        name = (c.get("nguoi") or "").strip() or DEFAULT_REVIEWER
        uid = (REVIEW_USER_PREFIX + name)[:255]
        key = (uid, text)
        known = by_key.get(key)
        if known is not None:
            stats["reviews_existing"] += 1
            order.append(known)
            continue
        created = parse_relative_time(c.get("thoi_gian"), now=now) or now
        r = Review(toilet_id=toilet_id, user_id=uid, rating=int(sao),
                   comment=text, created_at=created)
        db.add(r)
        by_key[key] = r
        order.append(r)
        pending.append(r)
        stats["reviews_created"] += 1
    if pending:
        db.flush()
        for r in pending:
            by_key[(r.user_id, (r.comment or "").strip())] = r.id
    return [getattr(x, "id", x) for x in order]


def _clean_urls(raw) -> list[str]:
    urls: list[str] = []
    for u in raw or []:
        u = str(u or "").strip()
        if u.startswith("http") and u not in urls:
            urls.append(u)
    return urls


def _import_photos(db, toilet_id, item: dict, stats: dict,
                   review_ids: list | None = None) -> None:
    """Import link_anh (ảnh địa điểm) + link_anh_trong_binh_luan (ảnh thảo
    luận, gắn review_id để hiện trong modal "Thảo luận")."""
    from sqlalchemy import select
    from app.models.photo import ToiletPhoto
    place_urls = _clean_urls(item.get("link_anh"))
    discussion_urls = _clean_urls(item.get("link_anh_trong_binh_luan"))
    urls = list(dict.fromkeys(place_urls + discussion_urls))
    if not urls:
        return
    existing = {p.url: p for p in db.execute(select(ToiletPhoto).where(
        ToiletPhoto.toilet_id == toilet_id)).scalars().all()}
    for u in urls:
        if u in existing:
            stats["photos_existing"] += 1
            continue
        p = ToiletPhoto(toilet_id=toilet_id, user_id=SOURCE, url=u)
        db.add(p)
        existing[u] = p
        stats["photos_created"] += 1
    if not discussion_urls:
        return
    # File crawl không tách ảnh theo từng bình luận -> chia vòng theo thứ tự
    # review của địa điểm. Ảnh đã có từ lần sync trước (review_id NULL) được
    # gắn bù; ảnh đã gắn review khác giữ nguyên (idempotent).
    if not review_ids:
        stats["discussion_photos_unlinked"] += len(discussion_urls)
        return
    for i, u in enumerate(discussion_urls):
        p = existing[u]
        if p.review_id is None:
            p.review_id = review_ids[i % len(review_ids)]
            stats["discussion_photos_linked"] += 1
        else:
            stats["discussion_photos_existing"] += 1


def sync_google_maps_json(json_path: str | Path = DEFAULT_JSON) -> dict:
    """Đọc file crawl -> enrich toilets + reviews + photos. Fail-soft từng địa điểm."""
    from sqlalchemy import func
    from app.core.database import SessionLocal
    from app.models.toilet import Toilet

    path = Path(json_path)
    if not path.exists():
        log.warning("google maps json not found: %s", path)
        return {"fetched": 0, "error": "file not found"}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        log.warning("google maps json load failed (fail-soft): %s", e)
        return {"fetched": 0, "error": str(e)}
    items = data.get("dia_diem") if isinstance(data, dict) else data
    if not isinstance(items, list):
        return {"fetched": 0, "error": "invalid json shape"}
    try:
        db = SessionLocal()
    except Exception as e:
        log.warning("DB unreachable, skip google maps import (fail-soft): %s", e)
        return {"fetched": len(items), "error": "db unreachable"}
    now = datetime.now(timezone.utc)
    stats = {"fetched": len(items), "matched": 0, "created": 0, "closed_skipped": 0,
             "reviews_created": 0, "reviews_existing": 0, "reviews_skipped": 0,
             "photos_created": 0, "photos_existing": 0,
             "discussion_photos_linked": 0, "discussion_photos_existing": 0,
             "discussion_photos_unlinked": 0, "errors": 0}
    claimed: set[str] = set()
    try:
        for idx, item in enumerate(items, 1):
            try:
                if not isinstance(item, dict):
                    stats["errors"] += 1
                    continue
                if is_closed_item(item):
                    stats["closed_skipped"] += 1
                    continue
                rec = build_google_record(item)
                t, how = _match_toilet(db, rec, claimed)
                if t is None:
                    if rec["latitude"] is None or rec["longitude"] is None:
                        stats["errors"] += 1
                        continue
                    t = Toilet(
                        name=rec["name"], address=rec["address"],
                        ward=rec["ward"], landmarks=rec["landmarks"],
                        rating=rec["rating"], review_count=rec["review_count"] or 0,
                        toilet_type=rec["toilet_type"],
                        source=SOURCE, source_id=rec["source_id"],
                        verification_status="UNVERIFIED",
                        location=func.ST_GeogFromText(
                            f"POINT({rec['longitude']} {rec['latitude']})"),
                    )
                    _apply_hours(t, rec)
                    db.add(t)
                    db.flush()
                    stats["created"] += 1
                else:
                    claimed.add(str(t.id))
                    stats["matched"] += 1
                    if rec["rating"] is not None:
                        t.rating = rec["rating"]
                    if rec["review_count"] is not None:
                        t.review_count = rec["review_count"]
                    _apply_hours(t, rec)
                    # Bộ data có `loai`: ghi đè type chuẩn (GAS_STATION /
                    # CONVENIENCE_STORE); file cũ chỉ bù khi toilet chưa có type.
                    if rec["toilet_type"] and (item.get("loai") or not t.toilet_type):
                        t.toilet_type = rec["toilet_type"]
                    if rec["name"] and not (t.name or "").strip():
                        t.name = rec["name"]
                    if rec["address"] and not (t.address or "").strip():
                        t.address = rec["address"]
                    if rec["ward"] and not (getattr(t, "ward", None) or "").strip():
                        t.ward = rec["ward"]
                    if rec["landmarks"] and not (getattr(t, "landmarks", None) or "").strip():
                        t.landmarks = rec["landmarks"]
                review_ids = _import_reviews(db, t.id, item, now, stats)
                _import_photos(db, t.id, item, stats, review_ids)
                db.commit()
            except Exception as e:
                db.rollback()
                stats["errors"] += 1
                log.warning("google maps item %r failed (fail-soft): %s",
                            (item or {}).get("id") if isinstance(item, dict) else item, e)
                continue
            if idx % 500 == 0:
                log.info("google maps import progress %d/%d: %s", idx, len(items), stats)
    finally:
        try:
            db.close()
        except Exception:
            pass
    log.info("google maps import done: %s", stats)
    return stats


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=None, help="File JSON crawl (mặc định: file trong app/seeds)")
    args = ap.parse_args()
    print(sync_google_maps_json(args.json or DEFAULT_JSON))
