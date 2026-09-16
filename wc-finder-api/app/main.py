from contextlib import asynccontextmanager
import logging
import time
import uuid
from fastapi import FastAPI, Request
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes.health import router as health_router
from app.api.routes.toilets import router as toilets_router
from app.api.routes.ai_scan import router as ai_scan_router
from app.api.routes.reviews import router as reviews_router
from app.api.routes.reports import router as reports_router
from app.api.routes.uploads import router as uploads_router
from app.api.routes.auth import router as auth_router
from app.api.routes.users import router as users_router
from app.api.routes.provinces import router as provinces_router
from app.api.routes.provinces import ward_router as wards_router
from app.core.rate_limit import limiter

@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        from app.api.routes.uploads import ensure_bucket
        ensure_bucket()
    except Exception:
        pass
    yield


app = FastAPI(title="WC Finder API", lifespan=lifespan)
app.state.limiter = limiter
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_exception_handler(RateLimitExceeded, lambda req, exc: JSONResponse(status_code=429, content={"detail": "rate limit exceeded"}))
app.add_middleware(SlowAPIMiddleware)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
log = logging.getLogger("wc-finder.api")

# Không log nhiễu từ healthcheck ở mức INFO.
_SKIP_INFO_PATHS = {"/health", "/api/v1/health"}


@app.middleware("http")
async def log_requests(request: Request, call_next):
    req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:8]
    request.state.request_id = req_id
    start = time.perf_counter()
    client = request.client.host if request.client else "-"
    skip_info = request.url.path in _SKIP_INFO_PATHS
    if not skip_info:
        log.info("-> %s %s client=%s req_id=%s query=%s",
                 request.method, request.url.path, client, req_id,
                 str(request.url.query)[:500] or "-")
    try:
        response = await call_next(request)
    except Exception:
        dur = (time.perf_counter() - start) * 1000
        log.exception("<- %s %s req_id=%s ERROR %.1fms",
                      request.method, request.url.path, req_id, dur)
        raise
    dur = (time.perf_counter() - start) * 1000
    response.headers["X-Request-ID"] = req_id
    if not skip_info:
        log.info("<- %s %s status=%s req_id=%s %.1fms",
                 request.method, request.url.path,
                 response.status_code, req_id, dur)
    return response
app.include_router(health_router)
app.include_router(health_router, prefix="/api/v1")
app.include_router(toilets_router, prefix="/api/v1")
app.include_router(ai_scan_router, prefix="/api/v1")
app.include_router(reviews_router, prefix="/api/v1")
app.include_router(reports_router, prefix="/api/v1")
app.include_router(uploads_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(provinces_router, prefix="/api/v1")
app.include_router(wards_router, prefix="/api/v1")
