# wc-finder-api/app/repositories/toilet_repository.py
from sqlalchemy import text
from sqlalchemy.orm import Session

NEARBY_SQL = text("""
SELECT id, name, toilet_type,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, review_count, verification_status,
  is_open_24h, opening_hours, last_verified_at
FROM toilets
WHERE ST_DWithin(location, ST_GeogFromText(:pt), :radius)
  AND (:free_only IS NULL OR is_free = :free_only)
  AND (:wheelchair IS NULL OR wheelchair = :wheelchair)
  AND (:gender IS NULL OR gender = :gender)
  AND (:open_now IS NULL OR is_open_24h = :open_now
       OR (:open_now = true AND opening_hours IS NOT NULL))
ORDER BY distance_meters ASC LIMIT :limit
""")

def search_nearby(db: Session, lat: float, lng: float, radius_m: int, limit: int,
                  free_only=None, wheelchair=None, gender=None, open_now=None):
    rows = db.execute(NEARBY_SQL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                   "limit": limit, "free_only": free_only,
                                   "wheelchair": wheelchair, "gender": gender,
                                   "open_now": open_now}).mappings().all()
    from app.services.search_service import to_walking_minutes, is_open_now
    out = []
    for r in rows:
        d = dict(r)
        resolved_open = is_open_now(d.get("is_open_24h"), d.get("opening_hours"))
        if resolved_open is None:
            resolved_open = d.get("is_open_24h")
        lv = d.get("last_verified_at")
        out.append({
            "id": d["id"],
            "name": d.get("name"),
            "toilet_type": d.get("toilet_type"),
            "latitude": d.get("latitude"),
            "longitude": d.get("longitude"),
            "distance_meters": d.get("distance_meters"),
            "walking_minutes": to_walking_minutes(d["distance_meters"]),
            "is_free": d.get("is_free"),
            "open_now": resolved_open,
            "rating": d.get("rating"),
            "review_count": d.get("review_count"),
            "verification_status": d.get("verification_status"),
            "last_verified_at": lv.isoformat() if lv is not None and hasattr(lv, "isoformat") else lv,
        })
    return out
