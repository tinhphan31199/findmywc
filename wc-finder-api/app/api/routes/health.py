from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db

router = APIRouter()


@router.get("/health")
def health():
    # Liveness: cố tình rẻ, không chạm DB/Redis.
    return {"status": "ok"}


def _redis_ping() -> None:
    from app.core.cache import client as cache_client

    cache_client().ping()


@router.get("/health/ready")
def health_ready(db: Session = Depends(get_db)):
    """Readiness: bắt buộc DB ping được (SELECT 1); Redis chỉ kiểm tra khi
    có cấu hình và không làm fail readiness (cache fail-open)."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        raise HTTPException(503, "cơ sở dữ liệu tạm thời không khả dụng")
    checks = {"database": "ok"}
    redis_url = (get_settings().REDIS_URL or "").strip()
    if redis_url:
        try:
            _redis_ping()
            checks["redis"] = "ok"
        except Exception:
            checks["redis"] = "degraded"
    return {"status": "ok", "checks": checks}
