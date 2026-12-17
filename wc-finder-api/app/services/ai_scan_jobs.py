"""Async job store cho AI-scan (Gemini quét WC ~20-30s).

Flow: POST /toilets/ai-scan tạo job (status=queued) và trả về ngay,
worker (FastAPI BackgroundTasks) chạy scan_toilets rồi cập nhật job.
FE poll GET /toilets/ai-scan/jobs/{job_id} mỗi 2s tới khi done/failed.

Lưu Redis (key aiscan:job:{id}, TTL 30 phút) để đa worker dùng chung;
rớt xuống memory dict khi Redis chết (fail-open, single-worker).
"""
import json
import logging
import time
import uuid

from app.core.cache import client

log = logging.getLogger(__name__)

JOB_TTL = 30 * 60  # giữ kết quả 30 phút cho FE poll muộn

QUEUED = "queued"
RUNNING = "running"
DONE = "done"
FAILED = "failed"

# Fallback khi Redis unreachable: {job_id: (expire_ts, job)}
_MEM: dict[str, tuple[float, dict]] = {}


def _key(job_id: str) -> str:
    return f"aiscan:job:{job_id}"


def create_job(location: str, latitude: float | None,
               longitude: float | None, limit: int,
               owner: str | None = None) -> dict:
    now = time.time()
    job = {
        "job_id": uuid.uuid4().hex,
        "owner": owner,
        "status": QUEUED,
        "location": location,
        "latitude": latitude,
        "longitude": longitude,
        "limit": limit,
        "model": None,
        "items": [],
        "total": 0,
        "saved": 0,
        "skipped": 0,
        "geocoded": 0,
        "dropped_far": 0,
        "error": None,
        "created_at": now,
        "updated_at": now,
    }
    save_job(job)
    return job


def save_job(job: dict) -> None:
    job["updated_at"] = time.time()
    try:
        client().set(_key(job["job_id"]), json.dumps(job, default=str),
                     ex=JOB_TTL)
        return
    except Exception as e:
        log.warning("ai-scan job: Redis lưu thất bại, dùng memory (%s)", e)
    _MEM[job["job_id"]] = (time.time() + JOB_TTL, job)


def get_job(job_id: str) -> dict | None:
    try:
        v = client().get(_key(job_id))
        if v:
            return json.loads(v)
    except Exception:
        pass
    slot = _MEM.get(job_id)
    if not slot:
        return None
    expire_ts, job = slot
    if expire_ts < time.time():
        _MEM.pop(job_id, None)
        return None
    return job
