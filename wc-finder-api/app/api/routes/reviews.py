import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.api.routes.uploads import _asset_base, _resolve_url
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter, user_or_ip_key
from app.models.photo import ToiletPhoto
from app.models.review import Review
from app.models.toilet import Toilet
from app.models.user import User
from app.schemas.review import ReviewCreate

router = APIRouter(tags=["reviews"])
DUPLICATE_REVIEW_DETAIL = "Bạn đã đánh giá địa điểm này rồi"


def recalc_toilet_rating(db: Session, toilet_id: uuid.UUID) -> None:
    agg = db.execute(
        select(
            func.avg(Review.rating),
            func.count(Review.id),
            func.avg(Review.cleanliness),
            func.count(func.distinct(Review.user_id)),
        )
        .where(Review.toilet_id == toilet_id)
    ).first()
    avg_rating, count, avg_clean, distinct_users = agg
    t = db.get(Toilet, toilet_id)
    t.rating = round(float(avg_rating), 2) if avg_rating is not None else None
    t.review_count = int(count or 0)
    t.cleanliness_score = round(float(avg_clean), 2) if avg_clean is not None else None
    if (t.verification_status == "UNVERIFIED" and int(distinct_users or 0) >= 3
            and (t.rating or 0) >= 3.0):
        t.verification_status = "COMMUNITY_VERIFIED"
        t.last_verified_at = datetime.now(timezone.utc)


def recalc_toilets_ratings(db: Session, toilet_ids: list[uuid.UUID]) -> None:
    """Tính lại rating cho nhiều toilet bằng 2 query gộp (tránh N+1 khi xoá user)."""
    if not toilet_ids:
        return
    rows = db.execute(
        select(
            Review.toilet_id,
            func.avg(Review.rating),
            func.count(Review.id),
            func.avg(Review.cleanliness),
            func.count(func.distinct(Review.user_id)),
        ).where(Review.toilet_id.in_(toilet_ids)).group_by(Review.toilet_id)
    ).all()
    agg = {r[0]: r for r in rows}
    toilets = db.execute(select(Toilet).where(Toilet.id.in_(toilet_ids))).scalars().all()
    now = datetime.now(timezone.utc)
    for t in toilets:
        row = agg.get(t.id)
        avg_rating = row[1] if row is not None else None
        count = row[2] if row is not None else 0
        avg_clean = row[3] if row is not None else None
        distinct_users = row[4] if row is not None else 0
        t.rating = round(float(avg_rating), 2) if avg_rating is not None else None
        t.review_count = int(count or 0)
        t.cleanliness_score = round(float(avg_clean), 2) if avg_clean is not None else None
        if (t.verification_status == "UNVERIFIED" and int(distinct_users or 0) >= 3
                and (t.rating or 0) >= 3.0):
            t.verification_status = "COMMUNITY_VERIFIED"
            t.last_verified_at = now


def _toilet_or_404(db: Session, toilet_id: str) -> Toilet:
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t:
        raise HTTPException(404, "not found")
    return t


@router.post("/toilets/{toilet_id}/reviews", status_code=201)
@limiter.limit("10/minute")
@limiter.limit("5/minute", key_func=user_or_ip_key)
def create_review(request: Request, toilet_id: str, payload: ReviewCreate,
                  user_id: str = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    t = _toilet_or_404(db, toilet_id)
    # Mỗi user chỉ được đánh giá 1 lần / toilet (unique constraint DB chặn
    # race; kiểm tra trước để trả 409 thân thiện).
    existing = db.execute(
        select(Review.id).where(
            Review.toilet_id == t.id, Review.user_id == user_id
        ).limit(1)
    ).first()
    if existing:
        raise HTTPException(409, DUPLICATE_REVIEW_DETAIL)
    # P2: chuẩn hoá comment — chống spam khoảng trắng, giới hạn visited_at tương lai.
    comment = (payload.comment or "").strip() or None
    visited_at = payload.visited_at
    if visited_at is not None:
        now = datetime.now(timezone.utc)
        va = visited_at if visited_at.tzinfo else visited_at.replace(tzinfo=timezone.utc)
        if va > now:
            raise HTTPException(422, "visited_at cannot be in the future")
    r = Review(toilet_id=t.id, user_id=user_id, rating=payload.rating,
               cleanliness=payload.cleanliness, comment=comment,
               visited_at=visited_at)
    db.add(r)
    try:
        db.flush()
        recalc_toilet_rating(db, t.id)
        db.commit()
    except IntegrityError:
        # Hai request đồng thời cùng user/toilet: constraint DB chặn.
        db.rollback()
        raise HTTPException(409, DUPLICATE_REVIEW_DETAIL)
    return {"id": str(r.id), "rating": float(t.rating) if t.rating is not None else None,
            "review_count": t.review_count, "verification_status": t.verification_status}


@router.get("/toilets/{toilet_id}/reviews")
@limiter.limit("60/minute")
def list_reviews(request: Request, toilet_id: str, limit: int = Query(20, ge=1, le=100),
                 offset: int = Query(0, ge=0),
                 asset_base: str | None = Query(None),
                 db: Session = Depends(get_db)):
    t = _toilet_or_404(db, toilet_id)
    # total là tổng thật (trước đây trả len(rows) = độ dài 1 trang nên FE
    # không biết còn trang sau; kèm offset để FE phân trang "Tải thêm").
    total = db.execute(select(func.count()).select_from(Review)
                       .where(Review.toilet_id == t.id)).scalar_one()
    rows = db.execute(select(Review).where(Review.toilet_id == t.id)
                      .order_by(Review.created_at.desc())
                      .offset(offset).limit(limit)).scalars().all()
    # Ghép tên/avatar từ bảng users. user_id ẩn danh (device id) -> None.
    names: dict[str, dict] = {}
    uids = []
    for r in rows:
        try:
            uids.append(uuid.UUID(str(r.user_id)))
        except (ValueError, AttributeError):
            continue
    if uids:
        for u in db.execute(select(User).where(User.id.in_(uids))).scalars().all():
            names[str(u.id)] = {"id": str(u.id), "name": u.name}
    # Review import từ Google Maps: user_id dạng "google:<tên hiển thị>",
    # không có hàng trong users -> trả tên gốc để FE không hiện "Khách".
    for r in rows:
        sid = str(r.user_id)
        if sid.startswith("google:") and sid not in names:
            names[sid] = {"id": sid, "name": sid.split(":", 1)[1] or None}
    # Ảnh đính kèm từng review (DB lưu key, ghép domain FE gửi lên).
    _s = get_settings()
    _base = _asset_base(request, asset_base)
    photos_by_review: dict[str, list] = {}
    rids = [r.id for r in rows]
    if rids:
        for p in db.execute(select(ToiletPhoto).where(
                ToiletPhoto.toilet_id == t.id,
                ToiletPhoto.review_id.in_(rids),
                ToiletPhoto.status == "ACTIVE")
                .order_by(ToiletPhoto.created_at.desc())).scalars().all():
            photos_by_review.setdefault(str(p.review_id), []).append(
                {"id": str(p.id), "url": _resolve_url(p.url, _base, _s.S3_BUCKET)})
    return {"items": [{"id": str(r.id), "rating": r.rating, "cleanliness": r.cleanliness,
                       "comment": r.comment, "created_at": r.created_at.isoformat() if r.created_at else None,
                       "user": names.get(str(r.user_id)),
                       "photos": photos_by_review.get(str(r.id), [])}
                      for r in rows], "total": int(total)}
