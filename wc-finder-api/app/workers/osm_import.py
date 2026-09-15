import argparse
import logging
import httpx

OVERPASS = "https://overpass-api.de/api/interpreter"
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
    return {
        "name": mapped.get("name"),
        "latitude": element.get("lat"),
        "longitude": element.get("lon"),
        "is_free": mapped.get("is_free"),
        "wheelchair": mapped.get("wheelchair"),
        "opening_hours": mapped.get("opening_hours"),
        "gender": mapped.get("gender"),
        "source": "OSM",
        "source_id": f"{el_type}/{el_id}",
    }


def fetch(bbox: str):
    q = f"[out:json];node[amenity=toilets]({bbox});out;"
    return httpx.post(OVERPASS, data={"data": q}, timeout=60).json()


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


def run(bbox: str) -> dict:
    try:
        data = fetch(bbox)
    except Exception as e:
        log.warning("OSM fetch failed (fail-soft): %s", e)
        return {"fetched": 0, "error": str(e)}
    elements = data.get("elements", []) if isinstance(data, dict) else []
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


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", default=DEFAULT_BBOX,
                    help="Overpass bbox as south,west,north,east (lat_min,lon_min,lat_max,lon_max)")
    args = ap.parse_args()
    print(run(args.bbox))
