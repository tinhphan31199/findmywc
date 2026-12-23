from fastapi import APIRouter, Depends, HTTPException, Request, BackgroundTasks
import logging
import time
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_registered_user
from app.core.database import SessionLocal, get_db
from app.core.rate_limit import limiter, user_or_ip_key
from app.models.user import User
from app.schemas.toilet import (
    AiScanJob,
    AiScanJobAccepted,
    AiScanRequest,
)
from app.services import ai_scan_jobs, gemini_service

log = logging.getLogger("wc-finder.ai-scan")

router = APIRouter(prefix="/toilets", tags=["toilets"])


def _run_ai_scan_job(job_id: str, location: str,
                     latitude: float | None, longitude: float | None,
                     limit: int, req_id: str) -> None:
    """Worker chạy nền: gọi Gemini rồi cập nhật job thành done/failed.

    Mở Session DB riêng (không dùng session theo request vì request
    đã trả response trước khi job chạy xong).
    """
    job = ai_scan_jobs.get_job(job_id)
    if job is None:
        log.warning("ai-scan job %s không tìm thấy, bỏ qua", job_id)
        return
    job["status"] = ai_scan_jobs.RUNNING
    ai_scan_jobs.save_job(job)
    start = time.perf_counter()
    log.info("ai-scan JOB START job_id=%s req_id=%s location_len=%s lat=%s lng=%s limit=%s",
             job_id, req_id, len(location or ""), latitude, longitude, limit)
    db: Session | None = None
    try:
        db = SessionLocal()
        result = gemini_service.scan_toilets(
            location, latitude, longitude, limit, db=db, req_id=req_id,
        )
    except RuntimeError as e:
        msg = str(e)
        config_missing = "GEMINI_API_KEY" in msg or "google-genai" in msg
        job["status"] = ai_scan_jobs.FAILED
        job["error"] = (
            "Tính năng AI chưa được cấu hình"
            if config_missing
            else "Không thể quét AI lúc này, thử lại sau"
        )
        ai_scan_jobs.save_job(job)
        dur = (time.perf_counter() - start) * 1000
        log.warning("ai-scan JOB FAILED job_id=%s req_id=%s %.1fms err=%s",
                    job_id, req_id, dur, msg[:500])
        return
    except Exception:
        job["status"] = ai_scan_jobs.FAILED
        job["error"] = "Lỗi hệ thống, thử lại sau"
        ai_scan_jobs.save_job(job)
        log.exception("ai-scan JOB ERROR job_id=%s req_id=%s", job_id, req_id)
        return
    finally:
        if db is not None:
            try:
                db.close()
            except Exception:
                pass
    dur = (time.perf_counter() - start) * 1000
    items = result.get("items") or []
    job.update({
        "status": ai_scan_jobs.DONE,
        "model": result.get("model"),
        "items": items,
        "total": result.get("total", len(items)),
        "saved": result.get("saved", 0),
        "skipped": result.get("skipped", 0),
        "geocoded": result.get("geocoded", 0),
        "dropped_far": result.get("dropped_far", 0),
        "error": None,
    })
    ai_scan_jobs.save_job(job)
    log.info("ai-scan JOB DONE job_id=%s req_id=%s model=%s total=%s saved=%s skipped=%s geocoded=%s dropped_far=%s %.1fms",
             job_id, req_id, result.get("model"), result.get("total"),
             result.get("saved"), result.get("skipped"), result.get("geocoded"),
             result.get("dropped_far"), dur)


@router.post("/ai-scan", response_model=AiScanJobAccepted, status_code=202)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
@limiter.limit("20/day", key_func=user_or_ip_key)
def ai_scan(request: Request, payload: AiScanRequest,
            background: BackgroundTasks,
            user: User = Depends(get_current_registered_user),
            db: Session = Depends(get_db)):
    """Nhận yêu cầu quét WC, trả job ngay (202) để FE poll kết quả.

    Chỉ tài khoản đã đăng ký (token ẩn danh -> 403) để chặn lạm dụng chi
    phí Gemini; quota per-user theo phút + ngày.

    Body: {"location": "Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh",
           "latitude": 10.77, "longitude": 106.70, "limit": 10}

    FE poll GET /toilets/ai-scan/jobs/{job_id} mỗi 2s tới khi
    status done/failed rồi mới render danh sách.
    """
    req_id = getattr(request.state, "request_id", "-")
    client = request.client.host if request.client else "-"
    ua = request.headers.get("user-agent", "-")[:200]
    log.info("ai-scan ACCEPT req_id=%s client=%s ua=%r location_len=%s limit=%s",
             req_id, client, ua, len(payload.location or ""), payload.limit)
    # db param chỉ để giữ dependency/get_db nhất quán (health check DB sớm);
    # worker sẽ mở session riêng. Đóng session request ngay để khỏi giữ connection.
    try:
        db.close()
    except Exception:
        pass
    job = ai_scan_jobs.create_job(
        payload.location, payload.latitude, payload.longitude, payload.limit,
        owner=str(user.id),
    )
    background.add_task(
        _run_ai_scan_job, job["job_id"],
        payload.location, payload.latitude, payload.longitude,
        payload.limit, req_id,
    )
    return {"job_id": job["job_id"], "status": job["status"]}


@router.get("/ai-scan/jobs/{job_id}", response_model=AiScanJob)
@limiter.limit("60/minute")
@limiter.limit("60/minute", key_func=user_or_ip_key)
def ai_scan_job(request: Request, job_id: str,
                user: User = Depends(get_current_registered_user)):
    """FE poll mỗi 2s: queued/running -> chờ, done -> view items, failed -> báo lỗi."""
    job = ai_scan_jobs.get_job(job_id)
    if job is None or job.get("owner") != str(user.id):
        raise HTTPException(404, "job not found hoặc đã hết hạn")
    return job
