import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from app.core.cache import (
    PROVINCE_CACHE_TTL,
    cache_get,
    cache_set,
    province_list_key,
    ward_detail_key,
    wards_list_key,
)
from app.core.database import get_db
from app.core.rate_limit import limiter
from app.models.province import Province, Ward
from app.workers.province_sync import geocode_place

router = APIRouter(prefix="/provinces", tags=["provinces"])
ward_router = APIRouter(prefix="/wards", tags=["provinces"])


def _province_out(p: Province) -> dict:
    return {"code": p.code, "name": p.name, "codename": p.codename,
            "division_type": p.division_type, "phone_code": p.phone_code,
            "latitude": p.latitude, "longitude": p.longitude}


def _ward_out(w: Ward) -> dict:
    return {"code": w.code, "name": w.name, "codename": w.codename,
            "division_type": w.division_type, "province_code": w.province_code,
            "latitude": w.latitude, "longitude": w.longitude}


# Người dùng gõ tên không dấu ("ho chi minh"); codename là dạng slug ASCII
# ("ho_chi_minh") nên khớp được mà không cần cài extension unaccent.
def _codename_like(search: str) -> str:
    slug = re.sub(r"\s+", "_", search.strip().lower())
    return f"%{slug}%"


@router.get("")
@limiter.limit("60/minute")
def list_provinces(request: Request, search: str | None = Query(None, max_length=100),
                   db: Session = Depends(get_db)):
    key = province_list_key(search)
    hit = cache_get(key)
    if hit is not None:
        return hit
    # codename là ASCII nên thứ tự alphabet không phụ thuộc collation của DB
    # (order theo name sẽ đẩy "Đ..." xuống cuối trên cluster dùng collation C).
    stmt = select(Province).order_by(Province.codename)
    if search:
        stmt = stmt.where(or_(
            Province.name.ilike(f"%{search}%"),
            Province.codename.ilike(_codename_like(search)),
        ))
    rows = db.execute(stmt).scalars().all()
    resp = {"items": [_province_out(p) for p in rows], "total": len(rows)}
    cache_set(key, resp, ttl=PROVINCE_CACHE_TTL)
    return resp


@router.get("/{code}/wards")
@limiter.limit("60/minute")
def list_wards(request: Request, code: int, search: str | None = Query(None, max_length=100),
               limit: int = Query(200, ge=1, le=1000),
               db: Session = Depends(get_db)):
    key = wards_list_key(code, search, limit)
    hit = cache_get(key)
    if hit is not None:
        return hit
    stmt = select(Ward).where(Ward.province_code == code).order_by(Ward.codename).limit(limit)
    if search:
        stmt = select(Ward).where(
            Ward.province_code == code,
            or_(
                Ward.name.ilike(f"%{search}%"),
                Ward.codename.ilike(_codename_like(search)),
            ),
        ).order_by(Ward.codename).limit(limit)
    rows = db.execute(stmt).scalars().all()
    resp = {"items": [_ward_out(w) for w in rows], "total": len(rows)}
    cache_set(key, resp, ttl=PROVINCE_CACHE_TTL)
    return resp


@ward_router.get("/{code}")
@limiter.limit("20/minute")
def ward_detail(request: Request, code: int, db: Session = Depends(get_db)):
    key = ward_detail_key(code)
    hit = cache_get(key)
    if hit is not None:
        return hit
    w = db.get(Ward, code)
    if not w:
        raise HTTPException(404, "ward not found")
    if w.latitude is None or w.longitude is None:
        p = db.get(Province, w.province_code)
        query = f"{w.name}, {p.name if p else ''}, Vietnam".strip(", ")
        lat, lon = geocode_place(query)
        if lat is not None:
            w.latitude, w.longitude = lat, lon
            db.commit()
            db.refresh(w)
    out = _ward_out(w)
    p = db.get(Province, w.province_code)
    out["province"] = {"code": p.code, "name": p.name} if p else None
    cache_set(key, out, ttl=PROVINCE_CACHE_TTL)
    return out
