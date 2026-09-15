from fastapi import FastAPI
from app.api.routes.health import router as health_router
from app.api.routes.toilets import router as toilets_router

app = FastAPI(title="WC Finder API")
app.include_router(health_router)
app.include_router(health_router, prefix="/api/v1")
app.include_router(toilets_router, prefix="/api/v1")
