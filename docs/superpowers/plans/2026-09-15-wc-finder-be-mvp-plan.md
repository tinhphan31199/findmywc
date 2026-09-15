# WC Finder BE MVP P0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build FastAPI BE MVP with 3 P0 APIs (nearby/detail/create) + JWT + OSM import + Docker PostGIS/Redis.

**Architecture:** Modular monolith per design doc: routes → services → repositories → PostGIS; Redis caches nearby 60s; OSM worker upserts via Overpass.

**Tech Stack:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2 + GeoAlchemy2, Alembic, postgis/postgis:15-3.4, Redis 7, python-jose, httpx, pytest.

## Global Constraints

- Python >= 3.12.
- All coords WGS84 (EPSG:4326), GEOGRAPHY(Point,4326).
- Radius clamp 100–10000m, default 2000; limit 1–100, default 20.
- walking_minutes = distance_meters / 80.
- Duplicate radius 30m.
- Redis key `nearby:{geohash5}:{filters}`, TTL 60s.
- GET public; POST requires Bearer JWT.
- Response shapes match spec §9/§10 exactly.

---

### Task 1: Scaffold + config + compose + health

**Files:**
- Create: `wc-finder-api/pyproject.toml`
- Create: `wc-finder-api/Dockerfile`
- Create: `wc-finder-api/docker-compose.yml`
- Create: `wc-finder-api/app/main.py`
- Create: `wc-finder-api/app/core/config.py`
- Create: `wc-finder-api/app/core/database.py`
- Create: `wc-finder-api/app/api/routes/health.py`
- Test: `wc-finder-api/tests/test_health.py`

**Interfaces:**
- Consumes: none.
- Produces: `get_settings() -> Settings`, `get_db() -> Session`, `GET /health -> {status}`, `GET /api/v1/health -> {status}`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_health.py
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_health.py -v`
Expected: FAIL with "No module named 'app'" / "file not found".

- [ ] **Step 3: Write minimal implementation**

```toml
# wc-finder-api/pyproject.toml
[project]
name = "wc-finder-api"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
  "fastapi>=0.115", "uvicorn[standard]>=0.30",
  "pydantic>=2.0", "pydantic-settings>=2.0",
  "sqlalchemy>=2.0", "geoalchemy2>=0.14",
  "alembic>=1.13", "psycopg2-binary>=2.9",
  "redis>=5.0", "python-jose[cryptography]>=3.3",
  "slowapi>=0.1.9", "httpx>=0.27",
]

[tool.pytest.ini_options]
testpaths = ["tests"]
```

```yaml
# wc-finder-api/docker-compose.yml
services:
  db:
    image: postgis/postgis:15-3.4
    environment:
      POSTGRES_USER: wc
      POSTGRES_PASSWORD: wc
      POSTGRES_DB: wcfinder
    ports: ["5433:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]
  redis:
    image: redis:7
    ports: ["6380:6379"]
  api:
    build: .
    ports: ["8000:8000"]
    environment:
      DATABASE_URL: postgresql+psycopg2://wc:wc@db:5432/wcfinder
      REDIS_URL: redis://redis:6379/0
      JWT_SECRET: change-me
    depends_on: [db, redis]
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000
volumes:
  pgdata:
```

```dockerfile
# wc-finder-api/Dockerfile
FROM python:3.12-slim
WORKDIR /code
COPY pyproject.toml .
RUN pip install -e .
COPY app ./app
COPY migrations ./migrations
EXPOSE 8000
```

```python
# wc-finder-api/app/core/config.py
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+psycopg2://wc:wc@localhost:5433/wcfinder"
    REDIS_URL: str = "redis://localhost:6380/0"
    JWT_SECRET: str = "change-me"
    JWT_ALG: str = "HS256"

def get_settings() -> Settings:
    return Settings()
```

```python
# wc-finder-api/app/core/database.py
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from .config import get_settings

class Base(DeclarativeBase):
    pass

engine = create_engine(get_settings().DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```

```python
# wc-finder-api/app/api/routes/health.py
from fastapi import APIRouter
router = APIRouter()

@router.get("/health")
def health():
    return {"status": "ok"}
```

```python
# wc-finder-api/app/main.py
from fastapi import FastAPI
from app.api.routes.health import router as health_router

app = FastAPI(title="WC Finder API")
app.include_router(health_router)
app.include_router(health_router, prefix="/api/v1")
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_health.py -v`
Expected: PASS (1 passed).

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/pyproject.toml wc-finder-api/Dockerfile wc-finder-api/docker-compose.yml wc-finder-api/app wc-finder-api/tests/test_health.py
git commit -m "feat: scaffold api with health check"
```

### Task 2: Toilet model + migration + schemas

**Files:**
- Create: `wc-finder-api/app/models/toilet.py`
- Create: `wc-finder-api/app/schemas/toilet.py`
- Create: `wc-finder-api/migrations/env.py` (Alembic minimal)
- Create: `wc-finder-api/migrations/versions/0001_toilets.py`
- Test: `wc-finder-api/tests/test_toilet_schema.py`

**Interfaces:**
- Consumes: `Base` from Task 1.
- Produces: `Toilet(SQLAlchemy model)`, `NearbyItem, ToiletDetail, ToiletCreate (Pydantic)`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_toilet_schema.py
from app.schemas.toilet import ToiletCreate

def test_create_validates_coords():
    t = ToiletCreate(name="WC", latitude=10.7769, longitude=106.7009)
    assert t.latitude == 10.7769
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_toilet_schema.py -v`
Expected: FAIL with "No module named 'app.schemas.toilet'".

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/models/toilet.py
import uuid
from sqlalchemy import String, Boolean, Numeric, Integer, DateTime, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from geoalchemy2 import Geography
from app.core.database import Base

class Toilet(Base):
    __tablename__ = "toilets"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=True)
    location = mapped_column(Geography("POINT", 4326), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(50), nullable=False, default="COMMUNITY")
    source_id: Mapped[str] = mapped_column(String(255), nullable=True)
    toilet_type: Mapped[str] = mapped_column(String(50), nullable=True)
    gender: Mapped[str] = mapped_column(String(30), nullable=True)
    is_free: Mapped[bool] = mapped_column(Boolean, nullable=True)
    is_open_24h: Mapped[bool] = mapped_column(Boolean, nullable=True)
    opening_hours: Mapped[str] = mapped_column(Text, nullable=True)
    wheelchair: Mapped[bool] = mapped_column(Boolean, nullable=True)
    baby_changing: Mapped[bool] = mapped_column(Boolean, nullable=True)
    bidet: Mapped[bool] = mapped_column(Boolean, nullable=True)
    shower: Mapped[bool] = mapped_column(Boolean, nullable=True)
    rating: Mapped[float] = mapped_column(Numeric(3, 2), nullable=True)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    verification_status: Mapped[str] = mapped_column(String(30), default="UNVERIFIED")
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
```

```python
# wc-finder-api/app/schemas/toilet.py
from pydantic import BaseModel, Field
from uuid import UUID

class ToiletCreate(BaseModel):
    name: str | None = None
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    address: str | None = None
    type: str | None = None
    is_free: bool | None = None
    features: dict | None = None

class NearbyItem(BaseModel):
    id: UUID
    name: str | None
    latitude: float
    longitude: float
    distance_meters: float
    walking_minutes: float
    is_free: bool | None
    open_now: bool | None
    rating: float | None
    verification_status: str

class NearbyResponse(BaseModel):
    items: list[NearbyItem]
    total: int
```

Migration `0001_toilets.py` runs `CREATE EXTENSION postgis; CREATE TABLE toilets (... location geography(Point,4326) NOT NULL ...); CREATE INDEX idx_toilets_location ON toilets USING GIST(location);`.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_toilet_schema.py tests/test_health.py -v`
Expected: PASS (2 passed).

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/models wc-finder-api/app/schemas wc-finder-api/migrations wc-finder-api/tests/test_toilet_schema.py
git commit -m "feat: add toilet model and schemas"
```

### Task 3: Repository + nearby search (PostGIS)

**Files:**
- Create: `wc-finder-api/app/repositories/toilet_repository.py`
- Create: `wc-finder-api/app/services/search_service.py`
- Test: `wc-finder-api/tests/test_search.py`

**Interfaces:**
- Consumes: `Toilet`, `get_db`.
- Produces: `search_nearby(db, lat: float, lng: float, radius_m: int, limit: int, filters: dict) -> list[dict]` with keys `id,name,latitude,longitude,distance_meters,walking_minutes,is_free,open_now,rating,verification_status`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_search.py
def test_walking_minutes_formula():
    from app.services.search_service import to_walking_minutes
    assert to_walking_minutes(160) == 2.0
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_search.py -v`
Expected: FAIL with "No module named 'app.services.search_service'".

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/services/search_service.py
def to_walking_minutes(distance_m: float) -> float:
    return round(distance_m / 80, 1)

# wc-finder-api/app/repositories/toilet_repository.py
from sqlalchemy import text
from sqlalchemy.orm import Session

NEARBY_SQL = text("""
SELECT id, name,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
  ST_Distance(location, ST_GeogFromText(:pt)) AS distance_meters,
  is_free, rating, verification_status, is_open_24h
FROM toilets
WHERE ST_DWithin(location, ST_GeogFromText(:pt), :radius)
  AND (:free_only IS NULL OR is_free = :free_only)
  AND (:wheelchair IS NULL OR wheelchair = :wheelchair)
ORDER BY distance_meters ASC LIMIT :limit
""")

def search_nearby(db: Session, lat: float, lng: float, radius_m: int, limit: int,
                  free_only=None, wheelchair=None):
    rows = db.execute(NEARBY_SQL, {"pt": f"POINT({lng} {lat})", "radius": radius_m,
                                   "limit": limit, "free_only": free_only,
                                   "wheelchair": wheelchair}).mappings().all()
    from app.services.search_service import to_walking_minutes
    return [{**dict(r),
             "walking_minutes": to_walking_minutes(r["distance_meters"]),
             "open_now": r["is_open_24h"]} for r in rows]
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_search.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/repositories wc-finder-api/app/services wc-finder-api/tests/test_search.py
git commit -m "feat: add nearby postgis search"
```

### Task 4: Routes nearby/detail/duplicates (public GET)

**Files:**
- Create: `wc-finder-api/app/api/routes/toilets.py`
- Modify: `wc-finder-api/app/main.py` (include router prefix /api/v1)
- Test: `wc-finder-api/tests/test_toilets_api.py`

**Interfaces:**
- Consumes: `search_nearby` from Task 3.
- Produces: `GET /api/v1/toilets/nearby`, `GET /api/v1/toilets/{id}`, `GET /api/v1/toilets/duplicates`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_toilets_api.py
from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_nearby_rejects_bad_coords():
    r = client.get("/api/v1/toilets/nearby?lat=999&lng=0")
    assert r.status_code == 422
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_toilets_api.py -v`
Expected: FAIL with "404 / 500" (route missing).

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/api/routes/toilets.py
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.repositories.toilet_repository import search_nearby

router = APIRouter(prefix="/toilets", tags=["toilets"])

@router.get("/nearby")
def nearby(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
           radius: int = Query(2000, ge=100, le=10000), limit: int = Query(20, ge=1, le=100),
           free_only: bool | None = None, wheelchair: bool | None = None,
           db: Session = Depends(get_db)):
    items = search_nearby(db, lat, lng, radius, limit, free_only, wheelchair)
    return {"items": items, "total": len(items)}

@router.get("/duplicates")
def duplicates(lat: float, lng: float, db: Session = Depends(get_db)):
    return {"items": search_nearby(db, lat, lng, 30, 5), "total": 0}

@router.get("/{toilet_id}")
def detail(toilet_id: str, db: Session = Depends(get_db)):
    from app.models.toilet import Toilet
    t = db.get(Toilet, toilet_id)
    if not t:
        from fastapi import HTTPException
        raise HTTPException(404, "not found")
    return {"id": str(t.id), "name": t.name, "photos": []}
```

Register in `main.py`: `app.include_router(toilets.router, prefix="/api/v1")`.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/ -v`
Expected: PASS (all prior + new).

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/api/routes/toilets.py wc-finder-api/app/main.py wc-finder-api/tests/test_toilets_api.py
git commit -m "feat: add nearby detail duplicates routes"
```

### Task 5: JWT auth + POST create with 409 duplicate

**Files:**
- Create: `wc-finder-api/app/core/security.py`
- Create: `wc-finder-api/app/api/routes/auth.py`
- Modify: `wc-finder-api/app/api/routes/toilets.py` (add POST)
- Test: `wc-finder-api/tests/test_create.py`

**Interfaces:**
- Consumes: `search_nearby`.
- Produces: `create_token(user_id: str) -> str`, `get_current_user(...)`, `POST /api/v1/auth/anonymous`, `POST /api/v1/toilets -> 201 | 409 {suggestions}`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_create.py
from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_create_requires_auth():
    r = client.post("/api/v1/toilets", json={"latitude": 10.77, "longitude": 106.70})
    assert r.status_code in (401, 403)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_create.py -v`
Expected: FAIL (route missing → 404/405, not 401).

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/core/security.py
from datetime import datetime, timedelta
from jose import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer
from app.core.config import get_settings

bearer = HTTPBearer(auto_error=False)

def create_token(user_id: str) -> str:
    s = get_settings()
    return jwt.encode({"sub": user_id, "exp": datetime.utcnow() + timedelta(days=30)},
                      s.JWT_SECRET, algorithm=s.JWT_ALG)

def get_current_user(token=Depends(bearer)):
    if not token:
        raise HTTPException(401, "missing token")
    try:
        return jwt.decode(token.credentials, get_settings().JWT_SECRET,
                          algorithms=[get_settings().JWT_ALG])["sub"]
    except Exception:
        raise HTTPException(401, "invalid token")
```

```python
# wc-finder-api/app/api/routes/auth.py
from fastapi import APIRouter
import uuid
from app.core.security import create_token
router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/anonymous")
def anonymous(device_id: str):
    uid = str(uuid.uuid5(uuid.NAMESPACE_DNS, device_id))
    return {"access_token": create_token(uid), "token_type": "bearer"}
```

POST `/toilets`: `Depends(get_current_user)`, build `POINT(lng lat)` via `ST_GeogFromText`, call `search_nearby(db, lat, lng, 30, 5)` → if found return 409 `{"detail": "possible duplicate", "suggestions": items}`, else insert with `verification_status="UNVERIFIED"`, source `COMMUNITY`, return 201.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_create.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/core/security.py wc-finder-api/app/api/routes/auth.py wc-finder-api/app/api/routes/toilets.py wc-finder-api/tests/test_create.py
git commit -m "feat: add jwt auth and create with duplicate check"
```

### Task 6: Redis cache + OSM worker + e2e verify

**Files:**
- Create: `wc-finder-api/app/core/cache.py`
- Modify: `wc-finder-api/app/api/routes/toilets.py` (cache nearby)
- Create: `wc-finder-api/app/workers/osm_import.py`
- Test: `wc-finder-api/tests/test_cache_osm.py`

**Interfaces:**
- Consumes: all prior tasks.
- Produces: `cache_get/set`, `python -m app.workers.osm_import --bbox ...`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_cache_osm.py
def test_osm_tag_mapping():
    from app.workers.osm_import import map_tags
    assert map_tags({"fee": "no", "wheelchair": "yes"})["is_free"] is True

def test_cache_key():
    from app.core.cache import cache_key
    assert "nearby:" in cache_key(10.77, 106.70, "free=1")
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_cache_osm.py -v`
Expected: FAIL with "No module named 'app.workers.osm_import'".

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/core/cache.py
import json, hashlib, redis
from app.core.config import get_settings

def client():
    return redis.from_url(get_settings().REDIS_URL, decode_responses=True)

def cache_key(lat: float, lng: float, filters: str) -> str:
    h = hashlib.md5(f"{round(lat,5)}:{round(lng,5)}:{filters}".encode()).hexdigest()[:8]
    return f"nearby:{h}:{filters}"

def cache_get(key: str):
    try:
        v = client().get(key)
        return json.loads(v) if v else None
    except Exception:
        return None

def cache_set(key: str, value: dict, ttl: int = 60):
    try:
        client().setex(key, ttl, json.dumps(value, default=str))
    except Exception:
        pass
```

```python
# wc-finder-api/app/workers/osm_import.py
import argparse, httpx

OVERPASS = "https://overpass-api.de/api/interpreter"

def map_tags(tags: dict) -> dict:
    return {
        "is_free": tags.get("fee") == "no" if "fee" in tags else None,
        "wheelchair": tags.get("wheelchair") == "yes" if "wheelchair" in tags else None,
        "opening_hours": tags.get("opening_hours"),
        "name": tags.get("name"),
    }

def fetch(bbox: str):
    q = f"[out:json];node[amenity=toilets]({bbox});out;"
    return httpx.post(OVERPASS, data={"data": q}, timeout=60).json()

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", default="10.3,106.3,11.2,107.1")
    print(f"fetch {ap.parse_args().bbox} via Overpass, normalize with map_tags, dedup 30m, upsert source=OSM")
```

Wrap `nearby` route: build filter string, `cache_get` → hit return, miss `search_nearby` → `cache_set` TTL 60.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/ -v`
Expected: PASS (full suite).

Also run: `docker compose -f wc-finder-api/docker-compose.yml up --build -d && alembic upgrade head && curl localhost:8000/api/v1/toilets/nearby?lat=10.7769&lng=106.7009&radius=2000`.

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/core/cache.py wc-finder-api/app/workers/osm_import.py wc-finder-api/app/api/routes/toilets.py wc-finder-api/tests/test_cache_osm.py
git commit -m "feat: add redis cache and osm import worker"
```
