import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, Query, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session
from app.api.routes.uploads import _asset_base, _resolve_url
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.photo import ToiletPhoto
from app.models.toilet import Toilet
from app.repositories.toilet_repository import (
    search_nearby, search_nearby_with_total, count_nearby, items_by_ids)
from app.services import elastic_service
from app.services.search_service import (
    apply_open_filter,
    is_open_now,
    rank_items,
)
from app.services.text_utils import display_name
from app.core.cache import cache_key, cache_get, cache_set, invalidate_nearby_cache
from app.schemas.toilet import ToiletCreate
from app.core.rate_limit import limiter, user_or_ip_key
from app.workers.osm_import import parse_opening_hours

router = APIRouter(prefix="/toilets", tags=["toilets"])


@router.get("/nearby")
@limiter.limit("60/minute")
def nearby(request: Request, lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
           radius: int = Query(2000, ge=100, le=10000), limit: int = Query(20, ge=1, le=100),
           offset: int = Query(0, ge=0),
           free_only: bool | None = None, wheelchair: bool | None = None,
           gender: str | None = None, open_now: bool | None = None,
           toilet_type: str | None = None,
           q: str | None = Query(None, max_length=100),
           sort: str = Query("distance"),
           db: Session = Depends(get_db)):
    # P0 supported distance only; Phase 3 adds smart (weighted) and rating.
    # Other values fall back to distance.
    if sort not in ("distance", "smart", "rating"):
        sort = "distance"
    # Lọc theo loại (vd GAS_STATION cho "Cây xăng"): chuẩn hoá enum viết hoa.
    if toilet_type:
        toilet_type = toilet_type.strip().upper()
    q = (q or "").strip() or None
    filters = (f"r={radius}:l={limit}:o={offset}:f={free_only}:w={wheelchair}"
               f":g={gender}:t={toilet_type}:o={open_now}:s={sort}:q={(q or '').lower()}")
    key = cache_key(lat, lng, filters)
    hit = cache_get(key)
    if hit is not None:
        return hit
    if q:
        # ES-first: text search bỏ dấu, khớp cụm từ trong name/address
        # (address đã chứa phường/quận/tỉnh); không giới hạn bán kính —
        # từ khóa khớp ở đâu cũng trả, rank theo relevance rồi khoảng
        # cách. Lỗi/chưa cấu hình -> ILIKE.
        es = elastic_service.search_ids(q, lat, lng, limit, offset)
        if es is not None:
            items = items_by_ids(db, es["ids"], lat, lng, free_only, wheelchair,
                                 gender, open_now, toilet_type)
            items = apply_open_filter(items, open_now)
            # Filter SQL có thể loại bớt so với total của ES -> chặn total ảo.
            total = es["total"] if len(items) == len(es["ids"]) else offset + len(items)
            resp = {"items": items, "total": total}
            cache_set(key, resp, ttl=60)
            return resp
        # ILIKE không hiểu % _ -> đổi thành space để khỏi thành wildcard.
        q = q.replace("%", " ").replace("_", " ")
    # Over-fetch when filtering by open state: the SQL pre-filter is
    # is_open_24h-based, so widen the pool then tighten in Python with the
    # hours-aware resolved open_now. Pool luôn lấy từ đầu rồi cắt theo
    # offset để không hụt trang khi filter Python loại bớt dòng.
    if open_now is None:
        # P2: path phổ biến nhất chỉ cần 1 query (items + total).
        items, total = search_nearby_with_total(db, lat, lng, radius, limit, free_only, wheelchair,
                                                gender, open_now, toilet_type=toilet_type,
                                                offset=offset, q=q)
        items = apply_open_filter(items, open_now)[:limit]
    else:
        pool = search_nearby(db, lat, lng, radius, min(100, (offset + limit) * 5),
                             free_only, wheelchair, gender, open_now, toilet_type=toilet_type,
                             q=q)
        items = apply_open_filter(pool, open_now)[offset:offset + limit]
        total = count_nearby(db, lat, lng, radius, free_only, wheelchair, gender, open_now,
                             toilet_type=toilet_type, q=q)
    items = rank_items(items, radius, sort)
    resp = {"items": items, "total": total}
    cache_set(key, resp, ttl=60)
    return resp


@router.get("/duplicates")
@limiter.limit("60/minute")
def duplicates(request: Request, lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
               radius: int = Query(30, ge=1, le=100),
               db: Session = Depends(get_db)):
    items = search_nearby(db, lat, lng, radius, 5)
    return {"items": items, "total": len(items)}


@router.get("/{toilet_id}")
@limiter.limit("60/minute")
def detail(request: Request, toilet_id: str,
           asset_base: str | None = Query(None),
           db: Session = Depends(get_db)):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t or getattr(t, "status", "ACTIVE") not in (None, "ACTIVE"):
        # Toilet bị admin ẩn (status != ACTIVE) coi như không tồn tại.
        raise HTTPException(404, "not found")
    row = db.execute(
        text("SELECT ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude "
             "FROM toilets WHERE id = :id"),
        {"id": str(tid)},
    ).mappings().first()
    lat = row["latitude"] if row else None
    lng = row["longitude"] if row else None
    open_state = is_open_now(t.is_open_24h, t.opening_hours)
    if open_state is None:
        open_state = t.is_open_24h
    try:
        urls = db.execute(select(ToiletPhoto.url).where(
            ToiletPhoto.toilet_id == tid, ToiletPhoto.status == "ACTIVE",
            # Ẩn ảnh do Gemini tự gắn (user_id="AI"): ảnh web thường lệch
            # địa điểm (vd ảnh phòng khách sạn) -> chỉ trả ảnh cộng đồng.
            ToiletPhoto.user_id != "AI")
            .order_by(ToiletPhoto.created_at.desc())).scalars().all()
        s = get_settings()
        base = _asset_base(request, asset_base)
        photos = [_resolve_url(u, base, s.S3_BUCKET) for u in urls]
    except Exception:
        photos = []
    return {
        "id": str(t.id),
        "name": display_name(t.name),
        "toilet_type": t.toilet_type,
        "source": t.source,
        "address": t.address,
        "content": t.content,
        "gender": t.gender,
        "location": {"latitude": lat, "longitude": lng},
        "rating": float(t.rating) if t.rating is not None else None,
        "review_count": t.review_count,
        "is_free": t.is_free,
        "open_now": open_state,
        "opening_hours": t.opening_hours,
        "opening_time": t.opening_time,
        "closing_time": t.closing_time,
        "features": {
            "wheelchair": t.wheelchair,
            "baby_changing": t.baby_changing,
            "bidet": t.bidet,
            "shower": t.shower,
        },
        "verification": {
            "status": t.verification_status,
            "last_verified_at": t.last_verified_at.isoformat() if getattr(t, "last_verified_at", None) else None,
        },
        "photos": list(photos),
    }


def _do_create(payload: ToiletCreate, user_id: str, db: Session,
               background: BackgroundTasks):
    existing = search_nearby(db, payload.latitude, payload.longitude, 30, 5)
    if existing:
        return JSONResponse(status_code=409,
                            content={"detail": "possible duplicate", "suggestions": existing})
    feats = payload.features.model_dump(exclude_none=False) if payload.features else {}
    ttype = payload.type.value if hasattr(payload.type, "value") else payload.type
    gender = payload.gender.value if hasattr(payload.gender, "value") else payload.gender
    opening_hours = (payload.opening_hours or "").strip()[:100] or None
    opening_time = payload.opening_time
    closing_time = payload.closing_time
    if (not opening_time or not closing_time) and opening_hours:
        pt, pc = parse_opening_hours(opening_hours)
        opening_time = opening_time or pt
        closing_time = closing_time or pc
    t = Toilet(
        name=(payload.name or "").strip()[:255] or None, address=payload.address,
        toilet_type=ttype, gender=gender,
        is_free=payload.is_free,
        is_open_24h=payload.is_open_24h,
        opening_hours=opening_hours,
        opening_time=opening_time,
        closing_time=closing_time,
        wheelchair=feats.get("wheelchair"),
        baby_changing=feats.get("baby_changing"),
        bidet=feats.get("bidet"),
        shower=feats.get("shower"),
        verification_status="UNVERIFIED", source="COMMUNITY",
        created_by=user_id,
        location=func.ST_GeogFromText(f"POINT({payload.longitude} {payload.latitude})"),
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    invalidate_nearby_cache()
    # Đồng bộ ES chạy nền sau khi trả response (fail-soft, no-op nếu chưa
    # cấu hình) — không bắt request chờ mạng tới OpenSearch.
    doc = {
        "id": str(t.id), "name": t.name, "address": t.address,
        "toilet_type": t.toilet_type, "gender": t.gender,
        "is_free": t.is_free, "wheelchair": t.wheelchair,
        "baby_changing": t.baby_changing, "bidet": t.bidet, "shower": t.shower,
        "rating": None, "review_count": t.review_count or 0,
        "verification_status": t.verification_status,
        "is_open_24h": t.is_open_24h, "opening_hours": t.opening_hours,
        "location": {"lat": payload.latitude, "lon": payload.longitude},
    }
    if background is not None:
        background.add_task(elastic_service.index_doc, doc)
    else:
        elastic_service.index_doc(doc)
    return JSONResponse(status_code=201,
                        content={"id": str(t.id), "verification_status": t.verification_status})


@router.post("", status_code=201)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
def create_toilet(request: Request, payload: ToiletCreate, background: BackgroundTasks,
                  user_id: str = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    return _do_create(payload, user_id, db, background)


@router.post("/", status_code=201, include_in_schema=False)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
def create_toilet_slash(request: Request, payload: ToiletCreate, background: BackgroundTasks,
                        user_id: str = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    return _do_create(payload, user_id, db, background)
