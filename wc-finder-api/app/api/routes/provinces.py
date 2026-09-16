from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.province import Province, Ward

router = APIRouter(prefix="/provinces", tags=["provinces"])


@router.get("")
def list_provinces(search: str | None = Query(None), db: Session = Depends(get_db)):
    stmt = select(Province).order_by(Province.name)
    if search:
        stmt = stmt.where(Province.name.ilike(f"%{search}%"))
    rows = db.execute(stmt).scalars().all()
    return {
        "items": [
            {"code": p.code, "name": p.name, "codename": p.codename,
             "division_type": p.division_type, "phone_code": p.phone_code}
            for p in rows
        ],
        "total": len(rows),
    }


@router.get("/{code}/wards")
def list_wards(code: int, search: str | None = Query(None),
               limit: int = Query(200, ge=1, le=1000),
               db: Session = Depends(get_db)):
    stmt = select(Ward).where(Ward.province_code == code).order_by(Ward.name).limit(limit)
    if search:
        stmt = select(Ward).where(
            Ward.province_code == code, Ward.name.ilike(f"%{search}%")
        ).order_by(Ward.name).limit(limit)
    rows = db.execute(stmt).scalars().all()
    return {
        "items": [
            {"code": w.code, "name": w.name, "codename": w.codename,
             "division_type": w.division_type, "province_code": w.province_code}
            for w in rows
        ],
        "total": len(rows),
    }
