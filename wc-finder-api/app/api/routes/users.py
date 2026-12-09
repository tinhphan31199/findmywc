from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import delete as sa_delete, func, select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter
from app.models.photo import ToiletPhoto
from app.models.report import Report
from app.models.review import Review
from app.models.toilet import Toilet
from app.models.user import User

router = APIRouter(prefix="/users", tags=["users"])


class NameBody(BaseModel):
    name: str | None = None


def _find_user(db: Session, user_id: str) -> User | None:
    """User thật trong bảng users. Token ẩn danh (device id) -> None."""
    import uuid
    try:
        uid = uuid.UUID(str(user_id))
    except (ValueError, AttributeError):
        return None
    return db.get(User, uid)


@router.get("/me")
@limiter.limit("30/minute")
def my_profile(request: Request,
               user_id: str = Depends(get_current_user),
               db: Session = Depends(get_db)):
    """Tên + email resolve từ token. Không có (khách ẩn danh) -> để trống."""
    user = _find_user(db, user_id)
    if not user:
        return {"id": user_id, "email": None, "name": None}
    return {"id": str(user.id), "email": user.email, "name": user.name}


@router.patch("/me")
@limiter.limit("10/minute")
def update_profile(request: Request, body: NameBody,
                   user_id: str = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    """Lưu tên hiển thị. Cần tài khoản login (token ẩn danh -> 404)."""
    user = _find_user(db, user_id)
    if not user:
        raise HTTPException(404, "login required")
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(422, "name required")
    if len(name) > 60:
        raise HTTPException(422, "name too long (max 60)")
    user.name = name
    db.commit()
    return {"id": str(user.id), "email": user.email, "name": user.name}


@router.get("/me/stats")
@limiter.limit("30/minute")
def my_stats(request: Request,
             user_id: str = Depends(get_current_user),
             db: Session = Depends(get_db)):
    """Số liệu cho màn Cá nhân: đánh giá / đóng góp (toilets + ảnh)."""
    reviews = db.execute(
        select(func.count()).select_from(Review).where(Review.user_id == user_id)
    ).scalar() or 0
    photos = db.execute(
        select(func.count()).select_from(ToiletPhoto).where(ToiletPhoto.user_id == user_id)
    ).scalar() or 0
    toilets = db.execute(
        select(func.count()).select_from(Toilet).where(Toilet.created_by == user_id)
    ).scalar() or 0
    return {
        "reviews": int(reviews),
        "photos": int(photos),
        "toilets": int(toilets),
        "contributions": int(toilets) + int(photos),
    }


@router.delete("/me")
@limiter.limit("5/minute")
def delete_me(request: Request,
              user_id: str = Depends(get_current_user),
              db: Session = Depends(get_db)):
    """Xoá tài khoản: xoá user + nội dung cá nhân (đánh giá, ảnh, báo cáo).

    Địa điểm (toilets) là dữ liệu cộng đồng nên giữ lại. Token ẩn danh
    (device id, không có hàng trong bảng users) -> 404 login required.
    """
    user = _find_user(db, user_id)
    if not user:
        raise HTTPException(404, "login required")
    uid = str(user.id)
    # Toilets bị ảnh hưởng cần tính lại rating sau khi xoá review.
    toilet_ids = [
        row[0]
        for row in db.execute(
            select(Review.toilet_id).where(Review.user_id == uid).distinct()
        )
    ]
    db.execute(sa_delete(Review).where(Review.user_id == uid))
    db.execute(sa_delete(ToiletPhoto).where(ToiletPhoto.user_id == uid))
    db.execute(sa_delete(Report).where(Report.user_id == uid))
    from app.api.routes.reviews import recalc_toilet_rating
    for tid in toilet_ids:
        recalc_toilet_rating(db, tid)
    db.delete(user)
    db.commit()
    return {"ok": True}
