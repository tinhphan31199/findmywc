import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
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


def _public_base(request: Request) -> str | None:
    """Public base URL for the phone to reach object storage.

    docker-compose sets S3_PUBLIC_URL=http://localhost:9000, which a
    physical phone cannot reach (localhost = the phone itself). When the
    configured host is localhost-like, swap in the hostname the API
    request actually came from (e.g. 172.31.4.163), keeping the port.
    """
    from urllib.parse import urlparse, urlunparse
    s = get_settings()
    if not s.S3_PUBLIC_URL:
        return None
    try:
        req_host = (request.headers.get("host") or "").split(":")[0].split(",")[0].strip()
        parsed = urlparse(s.S3_PUBLIC_URL)
        if parsed.hostname in ("localhost", "127.0.0.1", "minio") and req_host:
            netloc = f"{req_host}:{parsed.port or 9000}"
            return urlunparse(parsed._replace(netloc=netloc))
    except Exception:
        pass
    return s.S3_PUBLIC_URL


def ensure_bucket() -> bool:
    """Create the S3 bucket if missing + allow public reads of objects.

    Fail-soft: False when unconfigured or any error (caller logs, app
    keeps running; presign still signs). Without a public-read policy,
    uploaded photos upload fine but GET returns 403 -> app shows nothing.
    """
    import json
    import logging
    s = get_settings()
    if not s.S3_ENDPOINT or not s.S3_BUCKET:
        return False
    try:
        client = _s3()
        try:
            client.head_bucket(Bucket=s.S3_BUCKET)
        except Exception:
            try:
                _s3().create_bucket(Bucket=s.S3_BUCKET)
            except Exception as e:
                logging.getLogger("uploads").warning("bucket ensure failed (fail-soft): %s", e)
                return False
        try:
            client.put_bucket_policy(Bucket=s.S3_BUCKET, Policy=json.dumps({
                "Version": "2012-10-17",
                "Statement": [{
                    "Effect": "Allow",
                    "Principal": {"AWS": "*"},
                    "Action": ["s3:GetObject"],
                    "Resource": [f"arn:aws:s3:::{s.S3_BUCKET}/*"],
                }],
            }))
        except Exception as e:
            logging.getLogger("uploads").warning("bucket policy failed (fail-soft): %s", e)
        return True
    except HTTPException:
        return False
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
    base = _public_base(request) or s.S3_ENDPOINT
    upload_url = post["url"]
    if base and s.S3_ENDPOINT and upload_url.startswith(s.S3_ENDPOINT):
        upload_url = base + upload_url[len(s.S3_ENDPOINT):]
    return {"upload_url": upload_url, "fields": post["fields"],
            "file_url": f"{base}/{s.S3_BUCKET}/{key}", "expires_in": 3600}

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


def _sniff_ext(data: bytes) -> str | None:
    """Magic bytes -> file ext. None when not a recognized image."""
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


@router.post("/toilets/{toilet_id}/photos/upload", status_code=201)
@limiter.limit("10/minute")
async def upload_photo(request: Request, toilet_id: str,
                       file: UploadFile = File(...),
                       review_id: str | None = Form(default=None),
                       user_id: str = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    """Upload ảnh qua BE: app gửi multipart, BE đẩy lên S3 rồi lưu record.

    Luồng này thay cho presigned-POST trực tiếp, để máy thật không cần
    gọi thẳng MinIO (chỉ cần gọi được API). Trả về {"id", "url"}.
    """
    import logging
    log = logging.getLogger("uploads")
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    s = get_settings()
    if not s.S3_ENDPOINT:
        raise HTTPException(501, "storage not configured")
    if not db.get(Toilet, tid):
        raise HTTPException(404, "not found")
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type not in EXT:
        raise HTTPException(400, f"unsupported image type: {content_type or 'unknown'} (only JPG/PNG/WEBP)")
    data = await file.read()
    if not data:
        raise HTTPException(400, "empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "image larger than 5MB")
    sniffed = _sniff_ext(data)
    if sniffed is None or EXT[content_type] != sniffed:
        raise HTTPException(400, "file is not a valid JPG/PNG/WEBP image")
    key = f"toilets/{uuid.uuid4()}.{EXT[content_type]}"
    try:
        _s3().put_object(Bucket=s.S3_BUCKET, Key=key, Body=data,
                         ContentType=content_type)
    except HTTPException:
        raise
    except Exception as e:
        log.warning("s3 put failed: %s", e)
        raise HTTPException(502, "storage upload failed")
    base = _public_base(request) or s.S3_ENDPOINT
    file_url = f"{base}/{s.S3_BUCKET}/{key}"
    # Gắn ảnh vào review (nếu có): phải thuộc đúng toilet này.
    rid = None
    if review_id:
        from app.models.review import Review
        try:
            rid = uuid.UUID(str(review_id))
        except (ValueError, AttributeError):
            raise HTTPException(404, "review not found")
        rev = db.get(Review, rid)
        if not rev or rev.toilet_id != tid:
            raise HTTPException(404, "review not found")
    p = ToiletPhoto(toilet_id=tid, user_id=user_id, url=file_url, review_id=rid)
    db.add(p)
    db.commit()
    return {"id": str(p.id), "url": file_url}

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
