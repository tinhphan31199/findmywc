# wc-finder-api/app/repositories/toilet_repository.py
from sqlalchemy import text
from sqlalchemy.orm import Session

# CAST rõ ràng cho mọi filter nullable: psycopg3 truyền None không rõ type,
# Postgres báo AmbiguousParameter khi so sánh trực tiếp (vd $3 IS NULL OR is_free = $3).
NEARBY_SQL = text("""
SELECT id, name, toilet_type, address,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, review_count, verification_status,
  is_open_24h, opening_hours, last_verified_at
FROM toilets
WHERE ST_DWithin(location, ST_GeogFromText(:pt), :radius)
  AND (CAST(:free_only AS BOOLEAN) IS NULL OR is_free = CAST(:free_only AS BOOLEAN))
  AND (CAST(:wheelchair AS BOOLEAN) IS NULL OR wheelchair = CAST(:wheelchair AS BOOLEAN))
  AND (CAST(:gender AS TEXT) IS NULL OR gender = CAST(:gender AS TEXT))
  AND (CAST(:toilet_type AS TEXT) IS NULL OR toilet_type = CAST(:toilet_type AS TEXT))
  AND (CAST(:open_now AS BOOLEAN) IS NULL OR is_open_24h = CAST(:open_now AS BOOLEAN)
       OR (CAST(:open_now AS BOOLEAN) = true AND opening_hours IS NOT NULL))
ORDER BY distance_meters ASC LIMIT :limit OFFSET :offset
""")

NEARBY_SQL_WITH_TOTAL = text("""
SELECT id, name, toilet_type, address,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, review_count, verification_status,
  is_open_24h, opening_hours, last_verified_at,
  COUNT(*) OVER() AS total
FROM toilets
WHERE ST_DWithin(location, ST_GeogFromText(:pt), :radius)
  AND (CAST(:free_only AS BOOLEAN) IS NULL OR is_free = CAST(:free_only AS BOOLEAN))
  AND (CAST(:wheelchair AS BOOLEAN) IS NULL OR wheelchair = CAST(:wheelchair AS BOOLEAN))
  AND (CAST(:gender AS TEXT) IS NULL OR gender = CAST(:gender AS TEXT))
  AND (CAST(:toilet_type AS TEXT) IS NULL OR toilet_type = CAST(:toilet_type AS TEXT))
  AND (CAST(:open_now AS BOOLEAN) IS NULL OR is_open_24h = CAST(:open_now AS BOOLEAN)
       OR (CAST(:open_now AS BOOLEAN) = true AND opening_hours IS NOT NULL))
ORDER BY distance_meters ASC LIMIT :limit OFFSET :offset
""")


def _row_to_item(d: dict):
    from app.services.search_service import to_walking_minutes, is_open_now
    resolved_open = is_open_now(d.get("is_open_24h"), d.get("opening_hours"))
    if resolved_open is None:
        resolved_open = d.get("is_open_24h")
    lv = d.get("last_verified_at")
    return {
            "id": d["id"],
            "name": d.get("name"),
            "toilet_type": d.get("toilet_type"),
            "address": d.get("address"),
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
        }


def search_nearby(db: Session, lat: float, lng: float, radius_m: int, limit: int,
                  free_only=None, wheelchair=None, gender=None, open_now=None,
                  toilet_type=None, offset: int = 0):
    rows = db.execute(NEARBY_SQL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                   "limit": limit, "free_only": free_only,
                                   "wheelchair": wheelchair, "gender": gender,
                                   "toilet_type": toilet_type,
                                   "open_now": open_now, "offset": offset}).mappings().all()
    return [_row_to_item(dict(r)) for r in rows]


def search_nearby_with_total(db: Session, lat: float, lng: float, radius_m: int, limit: int,
                             free_only=None, wheelchair=None, gender=None, open_now=None,
                             toilet_type=None, offset: int = 0) -> tuple[list, int]:
    """P2: 1 query trả cả items + total (COUNT OVER), giảm 50% round-trip
    cho path phổ biến open_now=None. Path open_now lọc Python vẫn dùng
    search_nearby + count_nearby như cũ vì total sau lọc giờ mở khác SQL."""
    rows = db.execute(NEARBY_SQL_WITH_TOTAL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                              "limit": limit, "free_only": free_only,
                                              "wheelchair": wheelchair, "gender": gender,
                                              "toilet_type": toilet_type,
                                              "open_now": open_now, "offset": offset}).mappings().all()
    out = [_row_to_item(dict(r)) for r in rows]
    total = int(rows[0]["total"]) if rows else 0
    return out, total


COUNT_NEARBY_SQL = text("""
SELECT COUNT(*) AS total
FROM toilets
WHERE ST_DWithin(location, ST_GeogFromText(:pt), :radius)
  AND (CAST(:free_only AS BOOLEAN) IS NULL OR is_free = CAST(:free_only AS BOOLEAN))
  AND (CAST(:wheelchair AS BOOLEAN) IS NULL OR wheelchair = CAST(:wheelchair AS BOOLEAN))
  AND (CAST(:gender AS TEXT) IS NULL OR gender = CAST(:gender AS TEXT))
  AND (CAST(:toilet_type AS TEXT) IS NULL OR toilet_type = CAST(:toilet_type AS TEXT))
  AND (CAST(:open_now AS BOOLEAN) IS NULL OR is_open_24h = CAST(:open_now AS BOOLEAN)
       OR (CAST(:open_now AS BOOLEAN) = true AND opening_hours IS NOT NULL))
""")

def count_nearby(db: Session, lat: float, lng: float, radius_m: int,
                 free_only=None, wheelchair=None, gender=None, open_now=None,
                 toilet_type=None) -> int:
    row = db.execute(COUNT_NEARBY_SQL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                        "free_only": free_only, "wheelchair": wheelchair,
                                        "gender": gender, "toilet_type": toilet_type,
                                        "open_now": open_now}).mappings().first()
    return int(row["total"]) if row else 0
