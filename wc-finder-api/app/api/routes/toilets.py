import uuid
from fastapi import APIRouter, Depends, Query, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import func, text
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user
from app.repositories.toilet_repository import search_nearby
from app.services.search_service import (
    apply_open_filter,
    is_open_now,
    rank_items,
)
from app.core.cache import cache_key, cache_get, cache_set, invalidate_nearby_cache
from app.schemas.toilet import ToiletCreate
from app.core.rate_limit import limiter

router = APIRouter(prefix="/toilets", tags=["toilets"])


@router.get("/nearby")
def nearby(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
           radius: int = Query(2000, ge=100, le=10000), limit: int = Query(20, ge=1, le=100),
           free_only: bool | None = None, wheelchair: bool | None = None,
           gender: str | None = None, open_now: bool | None = None,
           sort: str = Query("distance"),
           db: Session = Depends(get_db)):
    # P0 supported distance only; Phase 3 adds smart (weighted) and rating.
    # Other values fall back to distance.
    if sort not in ("distance", "smart", "rating"):
        sort = "distance"
    filters = f"r={radius}:l={limit}:f={free_only}:w={wheelchair}:g={gender}:o={open_now}:s={sort}"
    key = cache_key(lat, lng, filters)
    hit = cache_get(key)
    if hit is not None:
        return hit
    # Over-fetch when filtering by open state: the SQL pre-filter is
    # is_open_24h-based, so widen the pool then tighten in Python with the
    # hours-aware resolved open_now.
    fetch_limit = limit if open_now is None else min(100, limit * 5)
    items = search_nearby(db, lat, lng, radius, fetch_limit, free_only, wheelchair, gender, open_now)
    items = apply_open_filter(items, open_now)[:limit]
    items = rank_items(items, radius, sort)
    resp = {"items": items, "total": len(items)}
    cache_set(key, resp, ttl=60)
    return resp


@router.get("/duplicates")
def duplicates(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
               radius: int = Query(30, ge=1, le=100),
               db: Session = Depends(get_db)):
    items = search_nearby(db, lat, lng, radius, 5)
    return {"items": items, "total": len(items)}


@router.get("/{toilet_id}")
def detail(toilet_id: str, db: Session = Depends(get_db)):
    from app.models.toilet import Toilet
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t:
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
    from app.models.photo import ToiletPhoto
    from sqlalchemy import select
    try:
        photos = db.execute(select(ToiletPhoto.url).where(
            ToiletPhoto.toilet_id == tid, ToiletPhoto.status == "ACTIVE")
            .order_by(ToiletPhoto.created_at.desc())).scalars().all()
    except Exception:
        photos = []
    return {
        "id": str(t.id),
        "name": t.name,
        "toilet_type": t.toilet_type,
        "address": t.address,
        "location": {"latitude": lat, "longitude": lng},
        "rating": float(t.rating) if t.rating is not None else None,
        "review_count": t.review_count,
        "is_free": t.is_free,
        "open_now": open_state,
        "opening_hours": t.opening_hours,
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


def _do_create(payload: ToiletCreate, user_id: str, db: Session):
    existing = search_nearby(db, payload.latitude, payload.longitude, 30, 5)
    if existing:
        return JSONResponse(status_code=409,
                            content={"detail": "possible duplicate", "suggestions": existing})
    from app.models.toilet import Toilet
    feats = payload.features or {}
    t = Toilet(
        name=payload.name, address=payload.address,
        toilet_type=payload.type, gender=payload.gender,
        is_free=payload.is_free,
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
    return JSONResponse(status_code=201,
                        content={"id": str(t.id), "verification_status": t.verification_status})


@router.post("", status_code=201)
@limiter.limit("10/minute")
def create_toilet(request: Request, payload: ToiletCreate,
                  user_id: str = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    return _do_create(payload, user_id, db)


@router.post("/", status_code=201, include_in_schema=False)
@limiter.limit("10/minute")
def create_toilet_slash(request: Request, payload: ToiletCreate,
                        user_id: str = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    return _do_create(payload, user_id, db)
