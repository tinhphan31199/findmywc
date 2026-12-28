# wc-finder-api/app/repositories/toilet_repository.py
from sqlalchemy import text
from sqlalchemy.orm import Session

# CAST rõ ràng cho mọi filter nullable: psycopg3 truyền None không rõ type,
# Postgres báo AmbiguousParameter khi so sánh trực tiếp (vd $3 IS NULL OR is_free = $3).
# Có :q (text search) -> bỏ giới hạn bán kính: từ khóa khớp cột nào là trả,
# không phụ thuộc vị trí người dùng (fallback khi ES tắt/lỗi).
NEARBY_SQL = text("""
SELECT id, name, toilet_type, address, ward, landmarks,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, review_count, verification_status,
  is_open_24h, opening_hours, last_verified_at
FROM toilets
WHERE status = 'ACTIVE'
  AND (CAST(:q AS TEXT) IS NOT NULL
       OR ST_DWithin(location, ST_GeogFromText(:pt), :radius))
  AND (CAST(:free_only AS BOOLEAN) IS NULL OR is_free = CAST(:free_only AS BOOLEAN))
  AND (CAST(:wheelchair AS BOOLEAN) IS NULL OR wheelchair = CAST(:wheelchair AS BOOLEAN))
  AND (CAST(:gender AS TEXT) IS NULL OR UPPER(gender) = UPPER(CAST(:gender AS TEXT)))
  AND (CAST(:toilet_type AS TEXT) IS NULL OR UPPER(toilet_type) = UPPER(CAST(:toilet_type AS TEXT)))
  AND (CAST(:q AS TEXT) IS NULL OR name ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR address ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR ward ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR landmarks ILIKE '%' || CAST(:q AS TEXT) || '%')
  AND (CAST(:open_now AS BOOLEAN) IS NULL OR is_open_24h = CAST(:open_now AS BOOLEAN)
       OR (CAST(:open_now AS BOOLEAN) = true AND opening_hours IS NOT NULL))
ORDER BY distance_meters ASC LIMIT :limit OFFSET :offset
""")

NEARBY_SQL_WITH_TOTAL = text("""
SELECT id, name, toilet_type, address, ward, landmarks,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, review_count, verification_status,
  is_open_24h, opening_hours, last_verified_at,
  COUNT(*) OVER() AS total
FROM toilets
WHERE status = 'ACTIVE'
  AND (CAST(:q AS TEXT) IS NOT NULL
       OR ST_DWithin(location, ST_GeogFromText(:pt), :radius))
  AND (CAST(:free_only AS BOOLEAN) IS NULL OR is_free = CAST(:free_only AS BOOLEAN))
  AND (CAST(:wheelchair AS BOOLEAN) IS NULL OR wheelchair = CAST(:wheelchair AS BOOLEAN))
  AND (CAST(:gender AS TEXT) IS NULL OR UPPER(gender) = UPPER(CAST(:gender AS TEXT)))
  AND (CAST(:toilet_type AS TEXT) IS NULL OR UPPER(toilet_type) = UPPER(CAST(:toilet_type AS TEXT)))
  AND (CAST(:q AS TEXT) IS NULL OR name ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR address ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR ward ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR landmarks ILIKE '%' || CAST(:q AS TEXT) || '%')
  AND (CAST(:open_now AS BOOLEAN) IS NULL OR is_open_24h = CAST(:open_now AS BOOLEAN)
       OR (CAST(:open_now AS BOOLEAN) = true AND opening_hours IS NOT NULL))
ORDER BY distance_meters ASC LIMIT :limit OFFSET :offset
""")


def _row_to_item(d: dict):
    from app.services.search_service import to_walking_minutes, is_open_now
    from app.services.text_utils import display_name
    resolved_open = is_open_now(d.get("is_open_24h"), d.get("opening_hours"))
    if resolved_open is None:
        resolved_open = d.get("is_open_24h")
    lv = d.get("last_verified_at")
    return {
            "id": d["id"],
            "name": display_name(d.get("name")),
            "toilet_type": d.get("toilet_type"),
            "address": d.get("address"),
            "ward": d.get("ward"),
            "landmarks": d.get("landmarks"),
            "latitude": d.get("latitude"),
            "longitude": d.get("longitude"),
            "distance_meters": d.get("distance_meters"),
            "walking_minutes": to_walking_minutes(d["distance_meters"]),
            "is_free": d.get("is_free"),
            "open_now": resolved_open,
            "rating": float(d["rating"]) if d.get("rating") is not None else None,
            "review_count": d.get("review_count"),
            "verification_status": d.get("verification_status"),
            "last_verified_at": lv.isoformat() if lv is not None and hasattr(lv, "isoformat") else lv,
        }


def search_nearby(db: Session, lat: float, lng: float, radius_m: int, limit: int,
                  free_only=None, wheelchair=None, gender=None, open_now=None,
                  toilet_type=None, offset: int = 0, q=None):
    rows = db.execute(NEARBY_SQL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                   "limit": limit, "free_only": free_only,
                                   "wheelchair": wheelchair, "gender": gender,
                                   "toilet_type": toilet_type,
                                   "open_now": open_now, "offset": offset,
                                   "q": q}).mappings().all()
    return [_row_to_item(dict(r)) for r in rows]


def search_nearby_with_total(db: Session, lat: float, lng: float, radius_m: int, limit: int,
                             free_only=None, wheelchair=None, gender=None, open_now=None,
                             toilet_type=None, offset: int = 0, q=None) -> tuple[list, int]:
    """P2: 1 query trả cả items + total (COUNT OVER), giảm 50% round-trip
    cho path phổ biến open_now=None. Path open_now lọc Python vẫn dùng
    search_nearby + count_nearby như cũ vì total sau lọc giờ mở khác SQL."""
    rows = db.execute(NEARBY_SQL_WITH_TOTAL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                              "limit": limit, "free_only": free_only,
                                              "wheelchair": wheelchair, "gender": gender,
                                              "toilet_type": toilet_type,
                                              "open_now": open_now, "offset": offset,
                                              "q": q}).mappings().all()
    out = [_row_to_item(dict(r)) for r in rows]
    total = int(rows[0]["total"]) if rows else 0
    return out, total


COUNT_NEARBY_SQL = text("""
SELECT COUNT(*) AS total
FROM toilets
WHERE status = 'ACTIVE'
  AND (CAST(:q AS TEXT) IS NOT NULL
       OR ST_DWithin(location, ST_GeogFromText(:pt), :radius))
  AND (CAST(:free_only AS BOOLEAN) IS NULL OR is_free = CAST(:free_only AS BOOLEAN))
  AND (CAST(:wheelchair AS BOOLEAN) IS NULL OR wheelchair = CAST(:wheelchair AS BOOLEAN))
  AND (CAST(:gender AS TEXT) IS NULL OR UPPER(gender) = UPPER(CAST(:gender AS TEXT)))
  AND (CAST(:toilet_type AS TEXT) IS NULL OR UPPER(toilet_type) = UPPER(CAST(:toilet_type AS TEXT)))
  AND (CAST(:q AS TEXT) IS NULL OR name ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR address ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR ward ILIKE '%' || CAST(:q AS TEXT) || '%'
       OR landmarks ILIKE '%' || CAST(:q AS TEXT) || '%')
  AND (CAST(:open_now AS BOOLEAN) IS NULL OR is_open_24h = CAST(:open_now AS BOOLEAN)
       OR (CAST(:open_now AS BOOLEAN) = true AND opening_hours IS NOT NULL))
""")

def count_nearby(db: Session, lat: float, lng: float, radius_m: int,
                 free_only=None, wheelchair=None, gender=None, open_now=None,
                 toilet_type=None, q=None) -> int:
    row = db.execute(COUNT_NEARBY_SQL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                        "free_only": free_only, "wheelchair": wheelchair,
                                        "gender": gender, "toilet_type": toilet_type,
                                        "open_now": open_now, "q": q}).mappings().first()
    return int(row["total"]) if row else 0


# Hydrate kết quả ES theo danh sách id (giữ đúng thứ tự relevance từ ES).
# Vẫn áp filter như các query nearby để response không lệch semantics.
ITEMS_BY_IDS_SQL = text("""
SELECT id, name, toilet_type, address, ward, landmarks,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, review_count, verification_status,
  is_open_24h, opening_hours, last_verified_at
FROM toilets
WHERE status = 'ACTIVE'
  AND id = ANY(CAST(:ids AS uuid[]))
  AND (CAST(:free_only AS BOOLEAN) IS NULL OR is_free = CAST(:free_only AS BOOLEAN))
  AND (CAST(:wheelchair AS BOOLEAN) IS NULL OR wheelchair = CAST(:wheelchair AS BOOLEAN))
  AND (CAST(:gender AS TEXT) IS NULL OR UPPER(gender) = UPPER(CAST(:gender AS TEXT)))
  AND (CAST(:toilet_type AS TEXT) IS NULL OR UPPER(toilet_type) = UPPER(CAST(:toilet_type AS TEXT)))
  AND (CAST(:open_now AS BOOLEAN) IS NULL OR is_open_24h = CAST(:open_now AS BOOLEAN)
       OR (CAST(:open_now AS BOOLEAN) = true AND opening_hours IS NOT NULL))
""")


def items_by_ids(db: Session, ids: list[str], lat: float, lng: float,
                 free_only=None, wheelchair=None, gender=None, open_now=None,
                 toilet_type=None) -> list:
    import uuid as _uuid
    safe = []
    for i in ids:
        try:
            safe.append(str(_uuid.UUID(str(i))))
        except (ValueError, AttributeError):
            continue
    if not safe:
        return []
    rows = db.execute(ITEMS_BY_IDS_SQL, {
        "pt": f"POINT({lng} {lat})",
        "ids": "{" + ",".join(safe) + "}",
        "free_only": free_only, "wheelchair": wheelchair, "gender": gender,
        "toilet_type": toilet_type, "open_now": open_now,
    }).mappings().all()
    by_id = {str(r["id"]): _row_to_item(dict(r)) for r in rows}
    return [by_id[i] for i in safe if i in by_id]

FAVORITES_SQL = text("""
SELECT t.id, t.name, t.toilet_type, t.address, t.ward, t.landmarks,
  ST_Y(t.location::geometry) AS latitude, ST_X(t.location::geometry) AS longitude,
  CASE WHEN CAST(:lat AS DOUBLE PRECISION) IS NOT NULL
            AND CAST(:lng AS DOUBLE PRECISION) IS NOT NULL
       THEN ST_Distance(t.location, ST_GeogFromText(:pt))
       ELSE 0 END AS distance_meters,
  t.is_free, t.rating, t.review_count, t.verification_status,
  t.is_open_24h, t.opening_hours, t.last_verified_at
FROM favorites f
JOIN toilets t ON t.id = f.toilet_id
WHERE f.user_id = :uid AND t.status = 'ACTIVE'
ORDER BY f.created_at DESC
""")


def favorited_items(db: Session, user_id: str, lat=None, lng=None) -> list:
    pt = f"POINT({lng if lng is not None else 0} {lat if lat is not None else 0})"
    rows = db.execute(FAVORITES_SQL, {
        "uid": user_id, "lat": lat, "lng": lng, "pt": pt,
    }).mappings().all()
    return [_row_to_item(dict(r)) for r in rows]

