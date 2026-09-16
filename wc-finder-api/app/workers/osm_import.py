import argparse
import logging
import time
import httpx

OVERPASS = "https://overpass-api.de/api/interpreter"
OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.nchc.org.tw/api/interpreter",
]
NOMINATIM = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "wc-finder/0.1"
AREA_OFFSET = 3600000000
DEDUP_RADIUS_M = 30
# Overpass QL bbox order: south,west,north,east = lat_min,lon_min,lat_max,lon_max.
# Default covers Ho Chi Minh City metro: lat 10.3-11.2, lon 106.3-107.1.
DEFAULT_BBOX = "10.3,106.3,11.2,107.1"

log = logging.getLogger("osm_import")


def map_tags(tags: dict) -> dict:
    if tags.get("male") == "yes" and tags.get("female") == "yes":
        gender = "unisex"
    elif tags.get("female") == "yes":
        gender = "female"
    elif tags.get("male") == "yes":
        gender = "male"
    else:
        gender = tags.get("gender")
    return {
        "is_free": tags.get("fee") == "no" if "fee" in tags else None,
        "wheelchair": tags.get("wheelchair") == "yes" if "wheelchair" in tags else None,
        "opening_hours": tags.get("opening_hours"),
        "name": tags.get("name"),
        "gender": gender,
    }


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
    return {
        "name": mapped.get("name"),
        "latitude": lat,
        "longitude": lon,
        "is_free": mapped.get("is_free"),
        "wheelchair": mapped.get("wheelchair"),
        "opening_hours": mapped.get("opening_hours"),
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


def build_area_query(area_id: int) -> str:
    return (
        f"[out:json][timeout:90];area({area_id})->.a;"
        '(node["amenity"="toilets"](area.a);'
        'way["amenity"="toilets"](area.a);'
        'relation["amenity"="toilets"](area.a););out center;'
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
            return resp.json()
        except Exception as e:
            last_err = e
            log.warning("Overpass request failed (%s, fail-soft retry): %s", url, e)
            time.sleep(2)
            continue
    raise RuntimeError(f"All Overpass mirrors failed: {last_err}")


def fetch(bbox: str):
    q = f"[out:json];node[amenity=toilets]({bbox});out;"
    return _post_overpass(q, 60)


def fetch_by_area(area_id: int):
    q = build_area_query(area_id)
    return _post_overpass(q, 90)


def upsert_record(db, record: dict):
    from sqlalchemy import func
    from app.models.toilet import Toilet
    from app.repositories.toilet_repository import search_nearby

    if record.get("latitude") is None or record.get("longitude") is None:
        return {"skipped": True}
    lat, lng = record["latitude"], record["longitude"]
    existing = search_nearby(db, lat, lng, DEDUP_RADIUS_M, 5)
    if existing:
        return {"deduped": True}
    t = Toilet(
        name=record.get("name"),
        is_free=record.get("is_free"),
        wheelchair=record.get("wheelchair"),
        opening_hours=record.get("opening_hours"),
        gender=record.get("gender"),
        source="OSM",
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


def run(bbox: str) -> dict:
    try:
        data = fetch(bbox)
    except Exception as e:
        log.warning("OSM fetch failed (fail-soft): %s", e)
        return {"fetched": 0, "error": str(e)}
    elements = data.get("elements", []) if isinstance(data, dict) else []
    return _upsert_elements(elements)


def run_by_city(city: str) -> dict:
    try:
        geo = geocode_city(city)
    except Exception as e:
        log.warning("Geocode failed for %r (fail-soft): %s", city, e)
        return {"fetched": 0, "error": str(e)}
    try:
        data = fetch_by_area(geo["area_id"])
    except Exception as e:
        log.warning("OSM fetch by area failed (fail-soft): %s", e)
        return {"fetched": 0, "error": str(e), "city": city, "area_id": geo["area_id"]}
    elements = data.get("elements", []) if isinstance(data, dict) else []
    stats = _upsert_elements(elements)
    stats.update({"city": city, "area_id": geo["area_id"], "display_name": geo.get("display_name")})
    return stats


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--bbox", default=None,
                    help="Overpass bbox as south,west,north,east (lat_min,lon_min,lat_max,lon_max)")
    g.add_argument("--city", default=None,
                    help='City name, e.g. --city "Ho Chi Minh City" (Overpass area filter)')
    args = ap.parse_args()
    if args.city:
        print(run_by_city(args.city))
    else:
        print(run(args.bbox or DEFAULT_BBOX))
