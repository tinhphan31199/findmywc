from fastapi import APIRouter, Depends, HTTPException, Request
import logging
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.rate_limit import limiter
from app.schemas.toilet import AiScanRequest, AiScanResponse
from app.services import gemini_service

log = logging.getLogger("wc-finder.ai-scan")

router = APIRouter(prefix="/toilets", tags=["toilets"])


@router.post("/ai-scan", response_model=AiScanResponse)
@limiter.limit("10/minute")
def ai_scan(request: Request, payload: AiScanRequest, db: Session = Depends(get_db)):
    """Quét WC bằng Gemini theo vị trí user chọn (specgemini.md).

    Body: {"location": "Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh",
           "latitude": 10.77, "longitude": 106.70, "limit": 10}

    Kết quả Gemini tự lưu vào bảng toilets (source="AI",
    verification_status="UNVERIFIED"), bỏ qua item trùng trong 50m.
    """
    req_id = getattr(request.state, "request_id", "-")
    log.info("ai-scan req_id=%s location=%r lat=%s lng=%s limit=%s",
             req_id, payload.location, payload.latitude, payload.longitude, payload.limit)
    try:
        result = gemini_service.scan_toilets(
            payload.location,
            payload.latitude,
            payload.longitude,
            payload.limit,
            db=db,
        )
    except RuntimeError as e:
        msg = str(e)
        log.warning("ai-scan req_id=%s FAILED: %s", req_id, msg[:500])
        status = 503 if "GEMINI_API_KEY" in msg or "google-genai" in msg else 502
        raise HTTPException(status, msg)
    log.info("ai-scan req_id=%s OK model=%s total=%s saved=%s skipped=%s geocoded=%s",
             req_id, result.get("model"), result.get("total"),
             result.get("saved"), result.get("skipped"), result.get("geocoded"))
    return result
