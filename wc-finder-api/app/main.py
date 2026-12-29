from contextlib import asynccontextmanager
import logging
import re
import time
import uuid
from fastapi import FastAPI, Request
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from app.api.routes.health import router as health_router
from app.api.routes.toilets import router as toilets_router
from app.api.routes.parkings import router as parkings_router
from app.api.routes.affiliate import router as affiliate_router
from app.api.routes.reviews import router as reviews_router
from app.api.routes.reports import router as reports_router
from app.api.routes.uploads import router as uploads_router
from app.api.routes.admin import router as admin_router
from app.api.routes.client_errors import router as client_errors_router
from app.api.routes.gamification import router as gamification_router
from app.api.routes.auth import router as auth_router
from app.api.routes.users import router as users_router
from app.api.routes.favorites import router as favorites_router
from app.api.routes.provinces import router as provinces_router
from app.api.routes.provinces import ward_router as wards_router
from app.api.routes.places import router as places_router
from app.api.routes.routing import router as routing_router
from app.api.routes.stats import router as stats_router
from app.core.config import get_settings
from app.core.rate_limit import limiter

def _run_migrations() -> None:
    from pathlib import Path
    from alembic import command
    from alembic.config import Config
    from app.core.config import get_settings

    root = Path(__file__).resolve().parents[1]
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "migrations"))
    cfg.set_main_option("sqlalchemy.url", get_settings().DATABASE_URL)
    command.upgrade(cfg, "head")


@asynccontextmanager
async def lifespan(app: FastAPI):
    from app.core.config import get_settings, validate_production_settings
    settings = get_settings()
    validate_production_settings(settings)
    try:
        _run_migrations()
    except Exception:
        logging.getLogger("wc-finder.api").exception(
            "startup migration failed")
        raise
    try:
        from app.api.routes.uploads import ensure_bucket
        ensure_bucket()
    except Exception:
        pass
    # Không tự chạy seed/fuel_retail_import lúc startup (tránh đồng bộ lại
    # toàn bộ ~6481 địa điểm mỗi lần restart). Chạy tay bằng CLI khi cần.
    # Đồng bộ nền 5 ảnh minh hoạ Góc tiện ích lên S3 khi start (fail-soft).
    if getattr(settings, "AFFILIATE_ART_SYNC_ON_STARTUP", True):
        try:
            from app.services.affiliate_art import start_sync_background as start_art_sync
            start_art_sync()
        except Exception:
            logging.getLogger("wc-finder.api").exception(
                "affiliate art startup sync failed (fail-soft)")
    # Đồng bộ Elasticsearch chạy nền khi start (fail-soft) nếu bật rõ ràng.
    if settings.ELASTICSEARCH_SYNC_ON_STARTUP and settings.ELASTICSEARCH_URL:
        try:
            from app.services.elastic_service import start_sync_background as start_es_sync
            start_es_sync()
        except Exception:
            logging.getLogger("wc-finder.api").exception(
                "elastic startup sync failed (fail-soft)")
    yield


_IS_PROD = get_settings().is_production()

app = FastAPI(
    title="Flushy API",
    lifespan=lifespan,
    docs_url=None if _IS_PROD else "/docs",
    redoc_url=None if _IS_PROD else "/redoc",
    openapi_url=None if _IS_PROD else "/openapi.json",
)
app.state.limiter = limiter


class _BodyTooLargeError(BaseException):
    """Kế thừa BaseException để FastAPI/Starlette không bắt nhầm thành 400
    ('error parsing body') — lỗi này phải nổi lên middleware ngoài cùng."""


class _BodyLimitMiddleware:
    """Chặn body quá lớn: API JSON tối đa 1MB, upload ảnh tối đa 6MB."""

    API_MAX = 1 * 1024 * 1024
    UPLOAD_MAX = 6 * 1024 * 1024
    UPLOAD_SUFFIX = "/photos/upload"

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = (scope.get("path") or "").rstrip("/")
        limit = self.UPLOAD_MAX if path.endswith(self.UPLOAD_SUFFIX) else self.API_MAX
        headers = dict(scope.get("headers") or [])
        cl = headers.get(b"content-length")
        if cl is not None:
            try:
                if int(cl) > limit:
                    resp = JSONResponse(status_code=413, content={"detail": "request body too large"})
                    return await resp(scope, receive, send)
            except ValueError:
                pass
        received = 0
        response_started = False

        async def limited_receive():
            nonlocal received
            msg = await receive()
            if msg.get("type") == "http.request":
                received += len(msg.get("body", b""))
                if received > limit:
                    raise _BodyTooLargeError()
            return msg

        async def tracking_send(message):
            nonlocal response_started
            if message.get("type") == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracking_send)
        except _BodyTooLargeError:
            # Chunked/không khai báo Content-Length: chặn khi đọc body.
            if response_started:
                raise
            resp = JSONResponse(status_code=413, content={"detail": "request body too large"})
            await resp(scope, receive, send)


app.add_middleware(_BodyLimitMiddleware)


def _cors_origins() -> list[str]:
    settings = get_settings()
    origins = settings.cors_origin_list()
    # Dev mặc định cho phép Expo/Metro; production rỗng = tắt CORS (app mobile không cần).
    if not origins and not settings.is_production():
        return ["http://localhost:8081", "http://localhost:19006"]
    return origins


app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Request-ID",
        "X-Device-Id",
        "X-Device-Name",
        "X-Device-Platform",
        "X-Platform",
        "X-App-Version",
    ],
)
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5)
app.add_exception_handler(RateLimitExceeded, lambda req, exc: JSONResponse(status_code=429, content={"detail": "rate limit exceeded"}))
app.add_middleware(SlowAPIMiddleware)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)

_SECRET_QUERY_RE = re.compile(r"([?&](?:api_key|key)=)[^&\s\"']+", re.IGNORECASE)


class _RedactQuerySecrets(logging.Filter):
    """Không để URL request của httpx làm lộ api_key/key trong log."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:
            return True
        redacted = _SECRET_QUERY_RE.sub(r"\1***", message)
        if redacted != message:
            record.msg = redacted
            record.args = None
        return True


for _logger_name in ("httpx", "httpcore"):
    logging.getLogger(_logger_name).addFilter(_RedactQuerySecrets())

log = logging.getLogger("wc-finder.api")

# Không log nhiễu từ healthcheck ở mức INFO.
_SKIP_INFO_PATHS = {
    "/health", "/api/v1/health",
    "/health/ready", "/api/v1/health/ready",
}


@app.middleware("http")
async def log_requests(request: Request, call_next):
    req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:8]
    request.state.request_id = req_id
    start = time.perf_counter()
    client = request.client.host if request.client else "-"
    skip_info = request.url.path in _SKIP_INFO_PATHS
    if not skip_info:
        log.info("-> %s %s client=%s req_id=%s query_len=%d",
                 request.method, request.url.path, client, req_id,
                 len(request.url.query or ""))
    try:
        response = await call_next(request)
    except Exception:
        dur = (time.perf_counter() - start) * 1000
        log.exception("<- %s %s req_id=%s ERROR %.1fms",
                      request.method, request.url.path, req_id, dur)
        raise
    dur = (time.perf_counter() - start) * 1000
    response.headers["X-Request-ID"] = req_id
    # P2: security headers cơ bản, không tốn thêm middleware round-trip.
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    path = request.url.path
    if (path.startswith("/api/v1/auth")
            or path.startswith("/api/v1/affiliate")
            or path.startswith("/api/v1/gamification")
            or path.startswith("/api/v1/users/me/favorites")
            or path in ("/api/v1/users/me", "/api/v1/users/me/stats")):
        response.headers.setdefault("Cache-Control", "no-store")
    if _IS_PROD and (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "").lower() == "https"
    ):
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if not skip_info:
        log.info("<- %s %s status=%s req_id=%s %.1fms",
                 request.method, request.url.path,
                 response.status_code, req_id, dur)
    return response
app.include_router(health_router)
app.include_router(health_router, prefix="/api/v1", include_in_schema=False)
app.include_router(stats_router, prefix="/api/v1")
app.include_router(toilets_router, prefix="/api/v1")
app.include_router(parkings_router, prefix="/api/v1")
app.include_router(affiliate_router, prefix="/api/v1")
app.include_router(reviews_router, prefix="/api/v1")
app.include_router(reports_router, prefix="/api/v1")
app.include_router(uploads_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(gamification_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(favorites_router, prefix="/api/v1")
app.include_router(provinces_router, prefix="/api/v1")
app.include_router(wards_router, prefix="/api/v1")
app.include_router(places_router, prefix="/api/v1")
app.include_router(routing_router, prefix="/api/v1")
app.include_router(admin_router, prefix="/api/v1")
app.include_router(client_errors_router, prefix="/api/v1")
