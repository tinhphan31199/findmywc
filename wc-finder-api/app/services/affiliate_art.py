"""Ảnh minh hoạ Góc tiện ích: nguồn chuẩn trong BE, đồng bộ lên S3 cho admin."""

import logging
import threading
from pathlib import Path

from app.core.config import get_settings

log = logging.getLogger("affiliate_art")

AFFILIATE_ART_PREFIX = "affiliate/art/"
AFFILIATE_ART_CACHE_CONTROL = "public, max-age=31536000, immutable"
AFFILIATE_ART_SOURCE_DIR = Path(__file__).resolve().parents[1] / "assets" / "affiliate_art"

AFFILIATE_ART_KEYS: tuple[str, ...] = (
    "AFFILIATE_HERO",
    "AFFILIATE_COLLECTION_WC",
    "AFFILIATE_COLLECTION_TRAVEL",
    "AFFILIATE_COLLECTION_MOTO",
    "AFFILIATE_EMPTY",
)

AFFILIATE_ART_OBJECT_KEYS = frozenset(
    f"{AFFILIATE_ART_PREFIX}{key}.webp" for key in AFFILIATE_ART_KEYS
)


def affiliate_art_object_key(key: str) -> str:
    return f"{AFFILIATE_ART_PREFIX}{key}.webp"


def is_affiliate_art_object_key(key: str) -> bool:
    return key in AFFILIATE_ART_OBJECT_KEYS


def _is_webp(data: bytes) -> bool:
    return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def load_affiliate_art_payloads(
    source_dir: Path | None = None,
) -> list[tuple[str, bytes]]:
    base = source_dir if source_dir is not None else AFFILIATE_ART_SOURCE_DIR
    payloads: list[tuple[str, bytes]] = []
    for key in AFFILIATE_ART_KEYS:
        path = base / f"{key}.webp"
        if not path.is_file():
            raise FileNotFoundError(f"Thiếu ảnh minh hoạ Góc tiện ích: {path.name}")
        data = path.read_bytes()
        if not _is_webp(data):
            raise ValueError(f"Ảnh minh hoạ không phải WebP hợp lệ: {path.name}")
        payloads.append((key, data))
    return payloads


def sync_affiliate_art(settings=None, client=None, source_dir: Path | None = None) -> int:
    """Upload 5 ảnh minh hoạ lên S3 theo cấu hình BE; fail-soft khi lỗi."""
    try:
        s = settings if settings is not None else get_settings()
    except Exception as exc:
        log.warning("affiliate art: không đọc được cấu hình S3 (fail-soft): %s", exc)
        return 0
    endpoint = getattr(s, "S3_ENDPOINT", None) or ""
    bucket = getattr(s, "S3_BUCKET", None) or ""
    if not endpoint.strip() or not bucket.strip():
        return 0
    try:
        payloads = load_affiliate_art_payloads(source_dir)
    except Exception as exc:
        log.warning("affiliate art: ảnh nguồn không hợp lệ (fail-soft): %s", exc)
        return 0
    if client is None:
        try:
            from app.api.routes.uploads import _s3

            client = _s3()
        except Exception as exc:
            log.warning("affiliate art: không tạo được S3 client (fail-soft): %s", exc)
            return 0
    uploaded = 0
    for key, data in payloads:
        object_key = affiliate_art_object_key(key)
        try:
            client.put_object(
                Bucket=bucket,
                Key=object_key,
                Body=data,
                ContentType="image/webp",
                CacheControl=AFFILIATE_ART_CACHE_CONTROL,
            )
            uploaded += 1
        except Exception as exc:
            log.warning(
                "affiliate art: upload %s thất bại (fail-soft): %s",
                object_key,
                exc,
            )
    if uploaded:
        log.info("affiliate art: đã đồng bộ %d/%d ảnh lên S3", uploaded, len(payloads))
    return uploaded


def start_sync_background() -> threading.Thread:
    """Chạy đồng bộ ảnh lên S3 ở thread nền, không chặn startup API."""

    def _run() -> None:
        try:
            sync_affiliate_art()
        except Exception:
            log.exception("affiliate art: startup sync failed (fail-soft)")

    thread = threading.Thread(target=_run, daemon=True, name="affiliate-art-sync")
    thread.start()
    return thread
