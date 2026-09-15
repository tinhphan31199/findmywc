from fastapi import FastAPI
from app.api.routes.health import router as health_router

app = FastAPI(title="WC Finder API")
app.include_router(health_router)
app.include_router(health_router, prefix="/api/v1")
