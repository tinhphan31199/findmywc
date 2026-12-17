import json
import logging
import uuid
from urllib.parse import quote, urlparse, urlunparse

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter
from app.models.photo import ToiletPhoto
from app.models.review import Review
from app.models.toilet import Toilet
from app.schemas.upload import PresignRequest, PhotoCreate

log = logging.getLogger("uploads")

router = APIRouter(tags=["uploads"])
EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
MAX_BYTES = 5 * 1024 * 1024

_s3_client = None
_s3_cfg: tuple | None = None


def _s3():
    # Tái sử dụng 1 client boto3 (connection pool) thay vì tạo mới mỗi call.
    global _s3_client, _s3_cfg
    s = get_settings()
    if not s.S3_ENDPOINT:
        raise HTTPException(501, "storage not configured")
    cfg = (s.S3_ENDPOINT, s.S3_ACCESS_KEY, s.S3_SECRET_KEY, s.S3_REGION)
    if _s3_client is None or _s3_cfg != cfg:
        import boto3
        from botocore.config import Config
        kwargs = dict(
            endpoint_url=s.S3_ENDPOINT,
            aws_access_key_id=s.S3_ACCESS_KEY,
            aws_secret_access_key=s.S3_SECRET_KEY,
            config=Config(connect_timeout=5, read_timeout=15,
                          retries={"max_attempts": 2}),
        )
        if s.S3_REGION:
            kwargs["region_name"] = s.S3_REGION
        _s3_client = boto3.client("s3", **kwargs)
        _s3_cfg = cfg
    return _s3_client


def _public_base(request: Request) -> str | None:
    """Public base URL for the phone to reach object storage.

    docker-compose sets S3_PUBLIC_URL=http://localhost:9000, which a
    physical phone cannot reach (localhost = the phone itself). When the
    configured host is localhost-like, swap in the hostname the API
    request actually came from (e.g. 172.31.4.163), keeping the port.
    """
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


def _asset_base(request: Request, explicit: str | None) -> str:
    """Public origin của API do FE truyền vào (?asset_base=...),
    VD https tunnel cloudflare. Fallback: origin suy từ request
    (tôn trọng X-Forwarded-Proto khi chạy sau proxy/tunnel)."""
    v = (explicit or "").strip().rstrip("/")
    if v.startswith("http://") or v.startswith("https://"):
        # Cho phép truyền cả origin lẫn origin + /api/v1.
        if v.lower().endswith("/api/v1"):
            v = v[: -len("/api/v1")].rstrip("/")
        return v
    host = (request.headers.get("host") or "").split(",")[0].strip()
    if host:
        proto = ((request.headers.get("x-forwarded-proto")
                  or request.url.scheme or "http").split(",")[0].strip()
                 or "http")
        return f"{proto}://{host}"
    return ""


def _view_url(key: str, base: str) -> str:
    """URL xem ảnh qua BE: {base}/api/v1/photos/view?key=..."""
    return f"{base.rstrip('/')}/api/v1/photos/view?key={quote(key, safe='')}"


def _to_key(url_or_key: str, bucket: str) -> str:
    """Chuẩn hóa về S3 key để lưu DB. Full URL cũ (chứa /<bucket>/)
    -> cắt lấy key; external URL (ảnh AI) và key giữ nguyên."""
    v = (url_or_key or "").strip().split("?")[0]
    marker = f"/{bucket}/"
    i = v.find(marker)
    if i >= 0:
        return v[i + len(marker):].lstrip("/")
    if "://" in v:
        return url_or_key.strip()  # external, giữ nguyên
    return v.lstrip("/")


def _resolve_url(stored: str, base: str, bucket: str) -> str:
    """Ghép key trong DB thành URL xem ảnh qua BE để app render.
    External URL (ảnh AI) trả nguyên. Không có base thì fallback
    link S3 trực tiếp từ settings (tương thích cũ)."""
    v = (stored or "").strip()
    if v.startswith("http://") or v.startswith("https://"):
        marker = f"/{bucket}/"
        i = v.split("?")[0].find(marker)
        if i < 0:
            return v
        key = v.split("?")[0][i + len(marker):].lstrip("/")
    else:
        key = v.lstrip("/")
    if base:
        return _view_url(key, base)
    s = get_settings()
    return f"{s.S3_PUBLIC_URL.rstrip('/')}/{bucket}/{key}"


_bucket_ready: tuple[str, str] | None = None


def ensure_bucket() -> bool:
    """Create the S3 bucket if missing + allow public reads of objects.

    Fail-soft: False when unconfigured or any error (caller logs, app
    keeps running; presign still signs). Without a public-read policy,
    uploaded photos upload fine but GET returns 403 -> app shows nothing.
    Chỉ kiểm tra/tạo 1 lần cho mỗi (endpoint, bucket) trong process.
    """
    global _bucket_ready
    s = get_settings()
    if not s.S3_ENDPOINT or not s.S3_BUCKET:
        return False
    key = (s.S3_ENDPOINT, s.S3_BUCKET)
    if _bucket_ready == key:
        return True
    try:
        client = _s3()
        try:
            client.head_bucket(Bucket=s.S3_BUCKET)
        except Exception:
            try:
                client.create_bucket(Bucket=s.S3_BUCKET)
            except Exception as e:
                log.warning("bucket ensure failed (fail-soft): %s", e)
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
            log.warning("bucket policy failed (fail-soft): %s", e)
        _bucket_ready = key
        return True
    except HTTPException:
        return False
    except Exception as e:
        log.warning("bucket ensure failed (fail-soft): %s", e)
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
            "key": key, "file_url": f"{base}/{s.S3_BUCKET}/{key}",
            "expires_in": 3600}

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
    # DB chỉ lưu key/path; domain do FE gửi lên lúc đọc.
    key = _to_key(str(payload.url), get_settings().S3_BUCKET)
    p = ToiletPhoto(toilet_id=tid, user_id=user_id, url=key)
    db.add(p)
    db.commit()
    return {"id": str(p.id), "key": key}


def _sniff_ext(data: bytes) -> str | None:
    """Magic bytes -> file ext. None when not a recognized image."""
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def _strip_exif(data: bytes) -> bytes:
    """P2: lột EXIF (GPS, thiết bị) trước khi lưu S3 — spec §29.
    Re-encode qua Pillow, fail-soft trả raw khi Pillow thiếu/lỗi."""
    try:
        import io
        from PIL import Image
        img = Image.open(io.BytesIO(data))
        # Chuẩn hoá về RGB để JPEG không lỗi alpha, bỏ mọi metadata.
        if img.mode in ("RGBA", "LA", "PA"):
            bg = Image.new("RGB", img.size, (255, 255, 255))
            bg.paste(img, mask=img.split()[-1])
            img = bg
        elif img.mode != "RGB":
            img = img.convert("RGB")
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=85, optimize=True)
        return out.getvalue()
    except Exception:
        return data


@router.post("/toilets/{toilet_id}/photos/upload", status_code=201)
@limiter.limit("10/minute")
def upload_photo(request: Request, toilet_id: str,
                 file: UploadFile = File(...),
                 review_id: str | None = Form(default=None),
                 user_id: str = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    """Upload ảnh qua BE: app gửi multipart, BE đẩy lên S3 rồi lưu record.

    Luồng này thay cho presigned-POST trực tiếp, để máy thật không cần
    gọi thẳng MinIO (chỉ cần gọi được API). Trả về {"id", "url"}.
    Route sync (FastAPI chạy trong threadpool): boto3 + Pillow là blocking/CPU,
    không được chặn event loop.
    """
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
    data = file.file.read()
    if not data:
        raise HTTPException(400, "empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "image larger than 5MB")
    sniffed = _sniff_ext(data)
    if sniffed is None or EXT[content_type] != sniffed:
        raise HTTPException(400, "file is not a valid JPG/PNG/WEBP image")
    # P2: strip EXIF xong mới upload — ảnh JPEG chuẩn hoá, nhẹ hơn.
    data = _strip_exif(data)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "image larger than 5MB after processing")
    content_type = "image/jpeg"
    key = f"toilets/{uuid.uuid4()}.jpg"
    # Đảm bảo bucket + policy public-read ngay lúc upload (fail-soft, đã
    # cache sau lần đầu): nếu API start trước MinIO thì ensure lúc lifespan
    # đã hụt, PUT vẫn thành công nhưng GET ảnh sẽ 403 -> app upload xong mà
    # không render.
    ensure_bucket()
    try:
        _s3().put_object(Bucket=s.S3_BUCKET, Key=key, Body=data,
                         ContentType=content_type)
    except HTTPException:
        raise
    except Exception as e:
        log.warning("s3 put failed: %s", e)
        raise HTTPException(502, "storage upload failed")
    base = _asset_base(request, None)
    file_url = _view_url(key, base) if base else f"{s.S3_ENDPOINT}/{s.S3_BUCKET}/{key}"
    # Gắn ảnh vào review (nếu có): phải thuộc đúng toilet này.
    rid = None
    if review_id:
        try:
            rid = uuid.UUID(str(review_id))
        except (ValueError, AttributeError):
            raise HTTPException(404, "review not found")
        rev = db.get(Review, rid)
        if not rev or rev.toilet_id != tid:
            raise HTTPException(404, "review not found")
    p = ToiletPhoto(toilet_id=tid, user_id=user_id, url=key, review_id=rid)
    db.add(p)
    db.commit()
    # DB chỉ lưu key/path; url đầy đủ ghép với domain lúc upload để
    # app dùng ngay, các lần đọc sau dùng ?asset_base=... do FE gửi.
    return {"id": str(p.id), "key": key, "url": file_url}

@router.get("/photos/view")
@limiter.limit("120/minute")
def view_photo(request: Request, key: str = Query(..., min_length=1, max_length=500),
               size: str = Query("full", max_length=10)):
    """Proxy xem ảnh S3 qua BE để app chỉ cần gọi được API
    (kể cả qua https tunnel), không cần gọi thẳng MinIO.

    DB chỉ lưu key (VD toilets/<uuid>.jpg); endpoint này đọc object
    từ S3 và stream về với đúng Content-Type + cache dài.

    Specbuild §7: `size=thumb` trả bản 400px JPEG nhẹ cho thumbnail
    160x100/120x80 (vài chục KB thay vì ảnh gốc vài trăm KB).
    """
    k = (key or "").strip().lstrip("/")
    parts = k.split("/")
    if not k or ".." in parts or "://" in k or not k.startswith("toilets/"):
        raise HTTPException(400, "invalid key")
    if size not in ("full", "thumb"):
        raise HTTPException(400, "invalid size")
    s = get_settings()
    if not s.S3_ENDPOINT:
        raise HTTPException(501, "storage not configured")
    # Thumb đã tạo trước đó -> trả ngay, không đọc lại ảnh gốc + resize
    # (Pillow là CPU-bound, trước đây chạy lại mỗi lần app load thumbnail).
    thumb_key = f"thumbs/{k}" if size == "thumb" else None
    if thumb_key:
        try:
            tobj = _s3().get_object(Bucket=s.S3_BUCKET, Key=thumb_key)
            return Response(
                content=tobj["Body"].read(),
                media_type=tobj.get("ContentType") or "image/jpeg",
                headers={"Cache-Control": "public, max-age=31536000, immutable"},
            )
        except Exception:
            pass
    try:
        obj = _s3().get_object(Bucket=s.S3_BUCKET, Key=k)
        body = obj["Body"].read()
        ctype = obj.get("ContentType") or {
            "jpg": "image/jpeg", "jpeg": "image/jpeg",
            "png": "image/png", "webp": "image/webp",
        }.get(k.rsplit(".", 1)[-1].lower() if "." in k else "", "image/jpeg")
    except Exception as e:
        msg = str(e)
        if "NoSuchKey" in msg or "NoSuchBucket" in msg or "404" in msg:
            raise HTTPException(404, "not found")
        raise HTTPException(502, "storage read failed")
    if size == "thumb":
        body, ctype = _make_thumb(body)
        # Lưu lại thumb best-effort cho các request sau (lỗi ghi không ảnh hưởng).
        if thumb_key:
            try:
                _s3().put_object(Bucket=s.S3_BUCKET, Key=thumb_key, Body=body,
                                 ContentType=ctype)
            except Exception:
                pass
    return Response(
        content=body,
        media_type=ctype,
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


def _make_thumb(data: bytes, max_edge: int = 400) -> tuple[bytes, str]:
    """Resize ảnh về thumbnail JPEG (fail-soft trả nguyên bản)."""
    try:
        import io
        from PIL import Image
        img = Image.open(io.BytesIO(data))
        if img.mode in ("RGBA", "LA", "PA"):
            bg = Image.new("RGB", img.size, (255, 255, 255))
            bg.paste(img, mask=img.split()[-1])
            img = bg
        elif img.mode != "RGB":
            img = img.convert("RGB")
        img.thumbnail((max_edge, max_edge))
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=70, optimize=True)
        return out.getvalue(), "image/jpeg"
    except Exception:
        return data, "image/jpeg"


@router.get("/toilets/{toilet_id}/photos")
@limiter.limit("60/minute")
def list_photos(request: Request, toilet_id: str,
                asset_base: str | None = Query(None),
                db: Session = Depends(get_db)):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    rows = db.execute(select(ToiletPhoto).where(
        ToiletPhoto.toilet_id == tid, ToiletPhoto.status == "ACTIVE",
        # Ẩn ảnh do Gemini tự gắn (user_id="AI") -> chỉ trả ảnh cộng đồng.
        ToiletPhoto.user_id != "AI")
        .order_by(ToiletPhoto.created_at.desc())).scalars().all()
    s = get_settings()
    base = _asset_base(request, asset_base)
    return {"items": [{"id": str(p.id), "url": _resolve_url(p.url, base, s.S3_BUCKET)}
                      for p in rows],
            "total": len(rows)}
