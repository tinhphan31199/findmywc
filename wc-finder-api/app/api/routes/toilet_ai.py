import logging
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_registered_user
from app.core.database import get_db
from app.core.rate_limit import limiter, user_or_ip_key
from app.models.toilet import Toilet
from app.models.user import User
from app.services import gemini_service
from app.services.text_utils import display_name

router = APIRouter(prefix="/toilets", tags=["toilets"])
log = logging.getLogger(__name__)


@router.post("/{toilet_id}/describe")
@limiter.limit("10/minute")
@limiter.limit("5/minute", key_func=user_or_ip_key)
@limiter.limit("50/day", key_func=user_or_ip_key)
def describe(request: Request, toilet_id: str,
             user: User = Depends(get_current_registered_user),
             db: Session = Depends(get_db)):
    """Tạo mô tả Tổng quan bằng Gemini cho toilet chưa có content.

    Chỉ tài khoản đã đăng ký (token ẩn danh -> 403) để chặn lạm dụng chi
    phí gọi Gemini; quota per-user theo phút + ngày. Có content rồi thì trả
    luôn (cached). Chưa có -> gọi Gemini theo tên + tọa độ, lưu vào cột
    content rồi trả về. Gemini không có thông tin -> 404.
    """
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t:
        raise HTTPException(404, "not found")
    if t.content:
        return {"id": str(t.id), "content": t.content, "cached": True}
    row = db.execute(
        text("SELECT ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude "
             "FROM toilets WHERE id = :id"),
        {"id": str(tid)},
    ).mappings().first()
    lat = row["latitude"] if row else None
    lng = row["longitude"] if row else None
    try:
        content = gemini_service.describe_toilet(
            display_name(t.name), t.address, lat, lng,
            extra=f"loại {t.toilet_type}" if t.toilet_type else None,
        )
    except RuntimeError as e:
        msg = str(e)
        config_missing = "GEMINI_API_KEY" in msg or "google-genai" in msg
        log.warning("describe ai failed toilet_id=%s err=%s", toilet_id, msg[:300])
        if config_missing:
            raise HTTPException(503, "Tính năng AI chưa được cấu hình")
        raise HTTPException(502, "Không tạo được mô tả lúc này, thử lại sau")
    if not content:
        raise HTTPException(404, "no info")
    t.content = content
    db.add(t)
    db.commit()
    return {"id": str(t.id), "content": content, "cached": False}

