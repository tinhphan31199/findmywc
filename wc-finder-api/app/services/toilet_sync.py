"""Đồng bộ dữ liệu lồng của toilet (ảnh địa điểm, đánh giá/thảo luận, ảnh thảo luận).

Dùng bởi API thêm/cập nhật toilet (không cần đăng nhập):
- photos (toilet_photos.review_id NULL): danh sách gửi lên là danh sách cuối
  cùng của ảnh địa điểm. Ảnh khớp theo id; không có id thì khớp theo url.
  Ảnh cũ không còn trong danh sách bị đánh dấu status=DELETED (ẩn khỏi app,
  gửi lại cùng url sẽ được khôi phục ACTIVE).
- reviews: danh sách cuối cùng của đánh giá/thảo luận của toilet. Review khớp
  theo id; không có id thì khớp theo user_id (hoặc user_name ->
  "google:<tên>", cùng quy ước dữ liệu import Google Maps). Review cũ không
  còn trong danh sách bị xoá cùng ảnh thảo luận của nó.
- photos của từng review (ảnh thảo luận, toilet_photos.review_id = review.id):
  None/không gửi = giữ nguyên ảnh hiện có; [] = xoá hết; [...] = đồng bộ theo
  danh sách.
"""
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.photo import ToiletPhoto
from app.models.review import Review
from app.schemas.toilet import ReviewInput, ToiletPhotoInput

REVIEW_USER_PREFIX = "google:"
MAX_USER_ID_LEN = 255


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _scope_photos(db: Session, toilet_id: uuid.UUID,
                  review_id: uuid.UUID | None) -> list[ToiletPhoto]:
    where = [ToiletPhoto.toilet_id == toilet_id,
             ToiletPhoto.review_id.is_(None) if review_id is None
             else ToiletPhoto.review_id == review_id]
    return db.execute(select(ToiletPhoto).where(*where)).scalars().all()


def sync_photos(db: Session, toilet_id: uuid.UUID, review_id: uuid.UUID | None,
                items: list[ToiletPhotoInput], default_user_id: str) -> None:
    """Danh sách `items` là danh sách cuối cùng của phạm vi ảnh:
    review_id=None -> ảnh địa điểm; review_id=<uuid> -> ảnh thảo luận của review."""
    label = "ảnh thảo luận" if review_id is not None else "ảnh"
    existing = _scope_photos(db, toilet_id, review_id)
    by_id = {p.id: p for p in existing}
    unmatched = {p.id for p in existing}
    now = datetime.now(timezone.utc)
    for i, item in enumerate(items):
        target = None
        if item.id is not None:
            target = by_id.get(item.id)
            if target is None or item.id not in unmatched:
                raise HTTPException(
                    422, f"photos[{i}]: {label} {item.id} không thuộc toilet này hoặc bị trùng")
            unmatched.discard(item.id)
        else:
            for pid in sorted(unmatched):
                if by_id[pid].url == item.url:
                    target = by_id[pid]
                    unmatched.discard(pid)
                    break
        if target is not None:
            fields = item.model_fields_set
            target.url = item.url
            if "thumbnail_url" in fields:
                target.thumbnail_url = item.thumbnail_url
            if "user_id" in fields and item.user_id:
                target.user_id = item.user_id
            if "created_at" in fields and item.created_at is not None:
                target.created_at = _as_utc(item.created_at)
            # Khớp ảnh đang HIDDEN/DELETED -> trạng thái theo item (mặc định ACTIVE).
            target.status = item.status
        else:
            p = ToiletPhoto(
                id=uuid.uuid4(),
                toilet_id=toilet_id,
                review_id=review_id,
                user_id=item.user_id or default_user_id,
                url=item.url,
                thumbnail_url=item.thumbnail_url,
                status=item.status,
                created_at=_as_utc(item.created_at) or now,
            )
            db.add(p)
            by_id[p.id] = p
    for pid in unmatched:
        by_id[pid].status = "DELETED"


def _review_user_id(item: ReviewInput) -> str | None:
    if item.user_id:
        return item.user_id[:MAX_USER_ID_LEN]
    if item.user_name:
        return (REVIEW_USER_PREFIX + item.user_name)[:MAX_USER_ID_LEN]
    return None


def sync_reviews(db: Session, toilet_id: uuid.UUID, items: list[ReviewInput]) -> None:
    """Danh sách `items` là danh sách cuối cùng của reviews thuộc toilet."""
    existing = db.execute(select(Review).where(Review.toilet_id == toilet_id)).scalars().all()
    by_id = {r.id: r for r in existing}
    by_user = {r.user_id: r for r in existing}
    claimed: set[uuid.UUID] = set()
    now = datetime.now(timezone.utc)
    for i, item in enumerate(items):
        uid = _review_user_id(item)
        target = None
        if item.id is not None:
            target = by_id.get(item.id)
            if target is None:
                raise HTTPException(422, f"reviews[{i}]: review {item.id} không thuộc toilet này")
            if target.id in claimed:
                raise HTTPException(422, f"reviews[{i}]: trùng id review {item.id}")
        elif uid is not None:
            target = by_user.get(uid)
            if target is not None and target.id in claimed:
                raise HTTPException(
                    422, f"reviews[{i}]: trùng user_id '{uid}' trong danh sách reviews")
        if target is None and uid is None:
            raise HTTPException(
                422, f"reviews[{i}]: cần id hoặc user_id/user_name cho đánh giá mới")
        visited_at = _as_utc(item.visited_at)
        if visited_at is not None and visited_at > now:
            raise HTTPException(422, f"reviews[{i}]: visited_at không được ở tương lai")
        created_at = _as_utc(item.created_at)
        if target is None:
            r = Review(
                id=uuid.uuid4(), toilet_id=toilet_id, user_id=uid,
                rating=item.rating, cleanliness=item.cleanliness, comment=item.comment,
                visited_at=visited_at, created_at=created_at or now,
            )
            db.add(r)
            by_id[r.id] = r
            by_user[r.user_id] = r
        else:
            r = target
            if uid is not None and uid != r.user_id:
                other = by_user.get(uid)
                if other is not None and other is not r:
                    raise HTTPException(
                        422, f"reviews[{i}]: user_id '{uid}' đã thuộc review khác của toilet")
                if by_user.get(r.user_id) is r:
                    by_user.pop(r.user_id, None)
                r.user_id = uid
                by_user[uid] = r
            r.rating = item.rating
            r.cleanliness = item.cleanliness
            r.comment = item.comment
            if "visited_at" in item.model_fields_set:
                r.visited_at = visited_at
            if created_at is not None:
                r.created_at = created_at
        if item.photos is not None:
            sync_photos(db, toilet_id, r.id, item.photos, default_user_id=r.user_id)
        claimed.add(r.id)
    for rid, r in by_id.items():
        if rid in claimed:
            continue
        # Review bị bỏ khỏi danh sách: ẩn ảnh thảo luận của nó rồi xoá review.
        for p in _scope_photos(db, toilet_id, r.id):
            p.status = "DELETED"
        db.delete(r)
