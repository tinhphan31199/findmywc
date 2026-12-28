import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import delete as sa_delete, func, select
from sqlalchemy.orm import Session
from app.api.routes.reviews import recalc_toilets_ratings
from app.api.routes.uploads import delete_photo_objects
from app.core.cache import revoke_user_tokens
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter
from app.models.favorite import Favorite
from app.models.gamification import ContributionEvent, ToiletVerification
from app.models.photo import ToiletPhoto
from app.models.report import Report
from app.models.review import Review
from app.models.toilet import Toilet
from app.models.user import User
from app.models.user_session import UserSession
from app.schemas.user import NameBody
from app.services.gamification_service import get_gamification_summary

router = APIRouter(prefix="/users", tags=["users"])


def _find_user(db: Session, user_id: str) -> User | None:
    """User thật trong bảng users. Token ẩn danh (device id) -> None."""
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
    reviews_q = select(func.count()).select_from(Review).where(
        Review.user_id == user_id).scalar_subquery()
    photos_q = select(func.count()).select_from(ToiletPhoto).where(
        ToiletPhoto.user_id == user_id).scalar_subquery()
    toilets_q = select(func.count()).select_from(Toilet).where(
        Toilet.created_by == user_id).scalar_subquery()
    reviews, photos, toilets = (
        int(v or 0) for v in db.execute(select(reviews_q, photos_q, toilets_q)).one()
    )
    return {
        "reviews": reviews,
        "photos": photos,
        "toilets": toilets,
        "contributions": toilets + photos,
        "gamification": get_gamification_summary(db, user_id),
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
    photo_urls = list(db.execute(
        select(ToiletPhoto.url).where(ToiletPhoto.user_id == uid)
    ).scalars().all())
    db.execute(sa_delete(Review).where(Review.user_id == uid))
    db.execute(sa_delete(ToiletPhoto).where(ToiletPhoto.user_id == uid))
    db.execute(sa_delete(Report).where(Report.user_id == uid))
    db.execute(sa_delete(ContributionEvent).where(ContributionEvent.user_id == uid))
    db.execute(sa_delete(ToiletVerification).where(ToiletVerification.user_id == uid))
    db.execute(sa_delete(Favorite).where(Favorite.user_id == uid))
    db.execute(sa_delete(UserSession).where(UserSession.user_id == user.id))
    recalc_toilets_ratings(db, toilet_ids)
    db.delete(user)
    db.commit()
    # Token cũ của user bị thu hồi; ảnh trên S3 xoá best-effort.
    revoke_user_tokens(uid)
    delete_photo_objects(photo_urls)
    return {"ok": True}
