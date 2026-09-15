from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.repositories.toilet_repository import search_nearby

router = APIRouter(prefix="/toilets", tags=["toilets"])

@router.get("/nearby")
def nearby(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
           radius: int = Query(2000, ge=100, le=10000), limit: int = Query(20, ge=1, le=100),
           free_only: bool | None = None, wheelchair: bool | None = None,
           db: Session = Depends(get_db)):
    items = search_nearby(db, lat, lng, radius, limit, free_only, wheelchair)
    return {"items": items, "total": len(items)}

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
