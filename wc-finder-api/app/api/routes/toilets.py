from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user
from app.repositories.toilet_repository import search_nearby
from app.core.cache import cache_key, cache_get, cache_set

router = APIRouter(prefix="/toilets", tags=["toilets"])

@router.get("/nearby")
def nearby(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
           radius: int = Query(2000, ge=100, le=10000), limit: int = Query(20, ge=1, le=100),
           free_only: bool | None = None, wheelchair: bool | None = None,
           db: Session = Depends(get_db)):
    filters = f"r={radius}:l={limit}:f={free_only}:w={wheelchair}"
    key = cache_key(lat, lng, filters)
    hit = cache_get(key)
    if hit is not None:
        return hit
    items = search_nearby(db, lat, lng, radius, limit, free_only, wheelchair)
    resp = {"items": items, "total": len(items)}
    cache_set(key, resp, ttl=60)
    return resp

@router.get("/duplicates")
def duplicates(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180), db: Session = Depends(get_db)):
    items = search_nearby(db, lat, lng, 30, 5)
    return {"items": items, "total": len(items)}

@router.get("/{toilet_id}")
def detail(toilet_id: str, db: Session = Depends(get_db)):
    from app.models.toilet import Toilet
    t = db.get(Toilet, toilet_id)
    if not t:
        from fastapi import HTTPException
        raise HTTPException(404, "not found")
    return {"id": str(t.id), "name": t.name, "photos": []}

@router.post("", status_code=201)
def create_toilet(payload: dict, user_id: str = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    from sqlalchemy import func
    from fastapi.responses import JSONResponse
    from app.models.toilet import Toilet
    lat = payload.get("latitude")
    lng = payload.get("longitude")
    existing = search_nearby(db, lat, lng, 30, 5)
    if existing:
        return JSONResponse(status_code=409,
                            content={"detail": "possible duplicate", "suggestions": existing})
    t = Toilet(name=payload.get("name"), address=payload.get("address"),
               verification_status="UNVERIFIED", source="COMMUNITY",
               location=func.ST_GeogFromText(f"POINT({lng} {lat})"))
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"id": str(t.id), "verification_status": t.verification_status}
