"""Endpoint quản trị (takedown UGC): chỉ bật khi ADMIN_TOKEN được cấu hình.

Xác thực bằng header X-Admin-Token, so sánh constant-time. ADMIN_TOKEN rỗng
-> toàn bộ router trả 404 để không lộ sự tồn tại của endpoint admin.
"""
import hmac
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.routes.reviews import recalc_toilets_ratings
from app.core.cache import invalidate_nearby_cache
from app.core.config import get_settings
from app.core.database import get_db
from app.models.photo import ToiletPhoto
from app.models.report import Report
from app.models.review import Review
from app.models.toilet import Toilet

ToiletStatus = Literal["ACTIVE", "HIDDEN"]
VerificationStatus = Literal[
    "UNVERIFIED", "COMMUNITY_VERIFIED", "ADMIN_VERIFIED", "REPORTED", "CLOSED"
]
PhotoStatus = Literal["ACTIVE", "HIDDEN", "DELETED"]


def _require_admin(
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> None:
    expected = (get_settings().ADMIN_TOKEN or "").strip()
    if not expected:
        raise HTTPException(404, "not found")
    if not x_admin_token or not hmac.compare_digest(
        x_admin_token.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(401, "invalid admin token")


router = APIRouter(
    prefix="/admin", tags=["admin"], dependencies=[Depends(_require_admin)]
)


def _parse_uuid(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")


class ToiletStatusBody(BaseModel):
    status: ToiletStatus | None = None
    verification_status: VerificationStatus | None = None

    @model_validator(mode="after")
    def _at_least_one(self):
        if self.status is None and self.verification_status is None:
            raise ValueError("cần status hoặc verification_status")
        return self


class PhotoStatusBody(BaseModel):
    status: PhotoStatus


@router.get("/reports")
def list_open_reports(limit: int = Query(50, ge=1, le=500),
                      db: Session = Depends(get_db)):
    """Danh sách báo cáo đang mở (status=OPEN), mới nhất trước."""
    rows = db.execute(
        select(Report).where(Report.status == "OPEN")
        .order_by(Report.created_at.desc()).limit(limit)
    ).scalars().all()
    return {
        "items": [
            {
                "id": str(r.id),
                "toilet_id": str(r.toilet_id),
                "user_id": r.user_id,
                "type": r.type,
                "comment": r.comment,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
        "total": len(rows),
    }


@router.post("/toilets/{toilet_id}/status")
def set_toilet_status(toilet_id: str, body: ToiletStatusBody,
                      db: Session = Depends(get_db)):
    """Ẩn/hiện toilet (status HIDDEN/ACTIVE) hoặc đổi verification_status."""
    tid = _parse_uuid(toilet_id)
    t = db.get(Toilet, tid)
    if not t:
        raise HTTPException(404, "not found")
    if body.status is not None:
        t.status = body.status
    if body.verification_status is not None:
        t.verification_status = body.verification_status
    db.commit()
    # Cache nearby giữ 60s: xoá version để toilet bị ẩn biến mất ngay.
    invalidate_nearby_cache()
    return {
        "id": str(t.id),
        "status": t.status,
        "verification_status": t.verification_status,
    }


@router.delete("/reviews/{review_id}")
def delete_review(review_id: str, db: Session = Depends(get_db)):
    """Xoá review vi phạm và tính lại rating của toilet liên quan."""
    rid = _parse_uuid(review_id)
    r = db.get(Review, rid)
    if not r:
        raise HTTPException(404, "not found")
    toilet_id = r.toilet_id
    db.delete(r)
    db.flush()
    recalc_toilets_ratings(db, [toilet_id])
    db.commit()
    invalidate_nearby_cache()
    return {"ok": True}


@router.post("/photos/{photo_id}/status")
def set_photo_status(photo_id: str, body: PhotoStatusBody,
                     db: Session = Depends(get_db)):
    """Ẩn/xoá mềm ảnh: ảnh status != ACTIVE sẽ không còn được /photos/view trả."""
    pid = _parse_uuid(photo_id)
    p = db.get(ToiletPhoto, pid)
    if not p:
        raise HTTPException(404, "not found")
    p.status = body.status
    db.commit()
    return {"id": str(p.id), "status": p.status}
