import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import delete as sa_delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_registered_user
from app.core.database import get_db
from app.core.rate_limit import limiter
from app.models.favorite import Favorite
from app.models.toilet import Toilet
from app.models.user import User
from app.repositories.toilet_repository import favorited_items

router = APIRouter(prefix="/users/me/favorites", tags=["favorites"])


def _toilet_uuid(toilet_id: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")


@router.get("")
@limiter.limit("120/minute")
def list_favorites(
    request: Request,
    lat: float | None = Query(None, ge=-90, le=90),
    lng: float | None = Query(None, ge=-180, le=180),
    user: User = Depends(get_current_registered_user),
    db: Session = Depends(get_db),
):
    if lat is None or lng is None:
        lat = lng = None
    items = favorited_items(db, str(user.id), lat, lng)
    return {"items": items, "total": len(items)}


@router.put("/{toilet_id}")
@limiter.limit("120/minute")
def add_favorite(
    request: Request,
    toilet_id: str,
    user: User = Depends(get_current_registered_user),
    db: Session = Depends(get_db),
):
    tid = _toilet_uuid(toilet_id)
    toilet = db.get(Toilet, tid)
    if not toilet or getattr(toilet, "status", "ACTIVE") not in (None, "ACTIVE"):
        raise HTTPException(404, "not found")
    uid = str(user.id)
    existing = db.execute(
        select(Favorite).where(
            Favorite.user_id == uid, Favorite.toilet_id == tid)
    ).scalar_one_or_none()
    if existing is None:
        db.add(Favorite(user_id=uid, toilet_id=tid))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
    return {"ok": True, "toilet_id": str(tid), "favorited": True}


@router.delete("/{toilet_id}")
@limiter.limit("120/minute")
def remove_favorite(
    request: Request,
    toilet_id: str,
    user: User = Depends(get_current_registered_user),
    db: Session = Depends(get_db),
):
    tid = _toilet_uuid(toilet_id)
    db.execute(
        sa_delete(Favorite).where(
            Favorite.user_id == str(user.id), Favorite.toilet_id == tid)
    )
    db.commit()
    return {"ok": True, "toilet_id": str(tid), "favorited": False}
