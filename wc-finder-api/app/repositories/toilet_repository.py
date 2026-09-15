# wc-finder-api/app/repositories/toilet_repository.py
from sqlalchemy import text
from sqlalchemy.orm import Session

NEARBY_SQL = text("""
SELECT id, name,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, verification_status, is_open_24h
FROM toilets
WHERE ST_DWithin(location, ST_GeogFromText(:pt), :radius)
  AND (:free_only IS NULL OR is_free = :free_only)
  AND (:wheelchair IS NULL OR wheelchair = :wheelchair)
ORDER BY distance_meters ASC LIMIT :limit
""")

def search_nearby(db: Session, lat: float, lng: float, radius_m: int, limit: int,
                  free_only=None, wheelchair=None):
    rows = db.execute(NEARBY_SQL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                   "limit": limit, "free_only": free_only,
                                   "wheelchair": wheelchair}).mappings().all()
    from app.services.search_service import to_walking_minutes
    return [{**dict(r),
             "walking_minutes": to_walking_minutes(r["distance_meters"]),
             "open_now": r["is_open_24h"]} for r in rows]
