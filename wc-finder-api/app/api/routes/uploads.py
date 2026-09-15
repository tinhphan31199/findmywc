import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter
from app.models.photo import ToiletPhoto
from app.models.toilet import Toilet
from app.schemas.upload import PresignRequest, PhotoCreate

router = APIRouter(tags=["uploads"])
EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
MAX_BYTES = 5 * 1024 * 1024

def _s3():
    s = get_settings()
    if not s.S3_ENDPOINT:
        raise HTTPException(501, "storage not configured")
    import boto3
    return boto3.client("s3", endpoint_url=s.S3_ENDPOINT,
                        aws_access_key_id=s.S3_ACCESS_KEY,
                        aws_secret_access_key=s.S3_SECRET_KEY)


def ensure_bucket() -> bool:
    """Create the S3 bucket if missing. Fail-soft: False when unconfigured
    or any error (caller logs, app keeps running; presign still signs)."""
    import logging
    s = get_settings()
    if not s.S3_ENDPOINT or not s.S3_BUCKET:
        return False
    try:
        client = _s3()
        client.head_bucket(Bucket=s.S3_BUCKET)
        return True
    except HTTPException:
        return False
    except Exception:
        pass
    try:
        _s3().create_bucket(Bucket=s.S3_BUCKET)
        return True
    except Exception as e:
        logging.getLogger("uploads").warning("bucket ensure failed (fail-soft): %s", e)
        return False

@router.post("/uploads/presign")
@limiter.limit("10/minute")
def presign(request: Request, payload: PresignRequest,
            user_id: str = Depends(get_current_user)):
    s = get_settings()
    if not s.S3_ENDPOINT:
        raise HTTPException(501, "storage not configured")
    key = f"toilets/{uuid.uuid4()}.{EXT[payload.content_type]}"
    post = _s3().generate_presigned_post(
        s.S3_BUCKET, key,
        Conditions=[["content-length-range", 1, MAX_BYTES],
                    {"Content-Type": payload.content_type}],
        ExpiresIn=3600)
    upload_url = post["url"]
    if s.S3_PUBLIC_URL and s.S3_ENDPOINT and upload_url.startswith(s.S3_ENDPOINT):
        upload_url = s.S3_PUBLIC_URL + upload_url[len(s.S3_ENDPOINT):]
    return {"upload_url": upload_url, "fields": post["fields"],
            "file_url": f"{s.S3_PUBLIC_URL}/{s.S3_BUCKET}/{key}", "expires_in": 3600}

@router.post("/toilets/{toilet_id}/photos", status_code=201)
@limiter.limit("10/minute")
def add_photo(request: Request, toilet_id: str, payload: PhotoCreate,
              user_id: str = Depends(get_current_user),
              db: Session = Depends(get_db)):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    if not db.get(Toilet, tid):
        raise HTTPException(404, "not found")
    p = ToiletPhoto(toilet_id=tid, user_id=user_id, url=str(payload.url))
    db.add(p)
    db.commit()
    return {"id": str(p.id)}

@router.get("/toilets/{toilet_id}/photos")
def list_photos(toilet_id: str, db: Session = Depends(get_db)):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    rows = db.execute(select(ToiletPhoto).where(
        ToiletPhoto.toilet_id == tid, ToiletPhoto.status == "ACTIVE")
        .order_by(ToiletPhoto.created_at.desc())).scalars().all()
    return {"items": [{"id": str(p.id), "url": p.url} for p in rows],
            "total": len(rows)}
