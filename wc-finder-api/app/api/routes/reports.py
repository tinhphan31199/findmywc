import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter, user_or_ip_key
from app.models.report import Report
from app.models.toilet import Toilet
from app.schemas.report import ReportCreate
from app.services import elastic_service

router = APIRouter(tags=["reports"])
REPORT_FLAG_THRESHOLD = 3


@router.post("/toilets/{toilet_id}/reports", status_code=201)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
def create_report(request: Request, toilet_id: str, payload: ReportCreate,
                  background: BackgroundTasks,
                  user_id: str = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t:
        raise HTTPException(404, "not found")
    # 1 user chỉ tính 1 báo cáo / toilet (chống spam, không tạo trùng).
    existing = db.execute(
        select(Report).where(Report.toilet_id == t.id, Report.user_id == user_id).limit(1)
    ).scalars().first()
    if existing:
        return {"id": str(existing.id), "verification_status": t.verification_status}
    rep = Report(toilet_id=t.id, user_id=user_id, type=payload.type,
                 comment=(payload.comment or "").strip() or None)
    db.add(rep)
    db.flush()
    # Chỉ đánh dấu REPORTED khi đủ số người báo cáo khác nhau.
    reporter_count = int(db.execute(
        select(func.count()).select_from(Report).where(Report.toilet_id == t.id)
    ).scalar_one() or 0)
    changed = False
    if reporter_count >= REPORT_FLAG_THRESHOLD and t.verification_status not in ("REPORTED", "CLOSED"):
        t.verification_status = "REPORTED"
        changed = True
    db.commit()
    # Verify status đổi -> cập nhật doc ES chạy nền (fail-soft, no-op nếu
    # chưa cấu hình), không bắt request chờ OpenSearch.
    if changed:
        background.add_task(elastic_service.reindex_toilet, str(t.id))
    return {"id": str(rep.id), "verification_status": t.verification_status}
