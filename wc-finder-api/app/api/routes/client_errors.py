"""Kênh nhận báo lỗi client (app mobile) — không cần auth, rate limit theo IP."""
import logging

from fastapi import APIRouter, Request

from app.core.rate_limit import limiter
from app.schemas.client_error import ClientErrorReport

# Dùng chung logger ứng dụng để log tập trung cùng định dạng.
log = logging.getLogger("wc-finder.api")

router = APIRouter(tags=["client-errors"])

# Stack tối đa 4000 ký tự theo schema; log cắt ngắn hơn cho gọn 1 dòng.
LOG_STACK_MAX = 1000


@router.post("/client-errors", status_code=202)
@limiter.limit("30/minute")
def report_client_error(request: Request, payload: ClientErrorReport):
    stack = (payload.stack or "")[:LOG_STACK_MAX]
    # Một dòng log duy nhất; %r escape xuống dòng để không phá cấu trúc log.
    log.error(
        "client_error kind=%s platform=%s app_version=%s message=%r stack=%r",
        payload.kind, payload.platform, payload.app_version, payload.message, stack,
    )
    return {"ok": True}
