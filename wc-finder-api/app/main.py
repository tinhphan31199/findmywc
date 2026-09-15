from fastapi import FastAPI
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.responses import JSONResponse
from app.api.routes.health import router as health_router
from app.api.routes.toilets import router as toilets_router
from app.api.routes.reviews import router as reviews_router
from app.api.routes.auth import router as auth_router
from app.core.rate_limit import limiter

app = FastAPI(title="WC Finder API")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, lambda req, exc: JSONResponse(status_code=429, content={"detail": "rate limit exceeded"}))
app.add_middleware(SlowAPIMiddleware)
app.include_router(health_router)
app.include_router(health_router, prefix="/api/v1")
app.include_router(toilets_router, prefix="/api/v1")
app.include_router(reviews_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
