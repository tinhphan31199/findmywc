import uuid
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.cache import invalidate_nearby_cache
from app.core.database import get_db
from app.core.rate_limit import limiter
from app.core.security import get_current_user, get_optional_user
from app.models.gamification import ToiletVerification
from app.models.toilet import Toilet
from app.services import elastic_service
from app.services.gamification_service import (
    ACTION_TOILET_VERIFIED,
    get_gamification_summary,
    get_leaderboard,
    record_contribution,
    resolve_province,
    toilet_coordinates,
)

router = APIRouter(tags=["gamification"])


def _verifier_count(db: Session, toilet_id: uuid.UUID) -> int:
    return int(db.execute(
        select(func.count()).select_from(ToiletVerification)
        .where(ToiletVerification.toilet_id == toilet_id)
    ).scalar_one() or 0)


def _verify_response(
    db: Session,
    t: Toilet,
    *,
    user_id: str,
    verifier_count: int,
    already_verified: bool,
    promoted: bool,
    points_awarded: int,
) -> dict:
    return {
        "ok": True,
        "toilet_id": str(t.id),
        "verification_status": t.verification_status,
        "last_verified_at": (
            t.last_verified_at.isoformat()
            if getattr(t, "last_verified_at", None) else None
        ),
        "verifier_count": verifier_count,
        "promoted": promoted,
        "already_verified": already_verified,
        "points_awarded": points_awarded,
        "action": ACTION_TOILET_VERIFIED,
        "gamification": get_gamification_summary(db, user_id),
    }


@router.post("/toilets/{toilet_id}/verify")
@limiter.limit("30/minute")
def verify_toilet(
    request: Request,
    toilet_id: str,
    background: BackgroundTasks,
    user_id: str = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t or getattr(t, "status", "ACTIVE") not in (None, "ACTIVE"):
        raise HTTPException(404, "not found")
    if getattr(t, "created_by", None) and str(t.created_by) == user_id:
        raise HTTPException(409, "Bạn không thể tự xác minh địa điểm do mình thêm")

    existing = db.execute(
        select(ToiletVerification.id)
        .where(ToiletVerification.toilet_id == tid, ToiletVerification.user_id == user_id)
        .limit(1)
    ).first()
    if existing:
        return _verify_response(
            db, t,
            user_id=user_id,
            verifier_count=_verifier_count(db, tid),
            already_verified=True,
            promoted=False,
            points_awarded=0,
        )

    now = datetime.now(timezone.utc)
    db.add(ToiletVerification(toilet_id=tid, user_id=user_id, created_at=now))
    try:
        db.flush()
        verifier_count = _verifier_count(db, tid)
        promoted = False
        if (t.verification_status in ("UNVERIFIED", "REPORTED")
                and verifier_count >= 3):
            t.verification_status = "COMMUNITY_VERIFIED"
            promoted = True
        t.last_verified_at = now
        province_code, province_name = resolve_province(
            db, getattr(t, "address", None))
        if province_code is None:
            lat, lng = toilet_coordinates(db, tid)
            if lat is not None and lng is not None:
                province_code, province_name = resolve_province(db, None, lat, lng)
        event, created = record_contribution(
            db,
            user_id=user_id,
            action=ACTION_TOILET_VERIFIED,
            toilet_id=tid,
            province_code=province_code,
            province_name=province_name,
        )
        points_awarded = event.points if created else 0
        db.commit()
    except IntegrityError:
        # Hai request đồng thời cùng user/toilet: unique constraint chặn.
        db.rollback()
        t = db.get(Toilet, tid) or t
        return _verify_response(
            db, t,
            user_id=user_id,
            verifier_count=_verifier_count(db, tid),
            already_verified=True,
            promoted=False,
            points_awarded=0,
        )

    invalidate_nearby_cache()
    if background is not None:
        background.add_task(elastic_service.reindex_toilet, str(tid))
    else:
        elastic_service.reindex_toilet(str(tid))
    return _verify_response(
        db, t,
        user_id=user_id,
        verifier_count=verifier_count,
        already_verified=False,
        promoted=promoted,
        points_awarded=points_awarded,
    )


@router.get("/gamification/leaderboard")
@limiter.limit("60/minute")
def leaderboard(
    request: Request,
    province_code: int | None = Query(None, ge=1),
    scope: Literal["province", "national"] = Query("province"),
    limit: int = Query(50, ge=1, le=100),
    user_id: str | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    national = scope == "national"
    if national and province_code is not None:
        raise HTTPException(422, "province_code is not allowed with national scope")
    try:
        return get_leaderboard(
            db, user_id=user_id, province_code=province_code,
            national=national, limit=limit)
    except LookupError:
        raise HTTPException(404, "province not found")
