# WC Finder P1 Community Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Phase-2 community APIs: reviews + rating aggregation, reports, S3/MinIO presigned uploads + photos, verification promotion.

**Architecture:** Same modular monolith as P0: new routers (`reviews`, `reports`, `uploads`) under `/api/v1`, models + Alembic migrations 0003–0005, aggregation inside request transaction, S3 via boto3 presigned POST, MinIO service in compose for local dev.

**Tech Stack:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, PostGIS, boto3, MinIO (local S3), slowapi, pytest.

## Global Constraints

- Python >= 3.12.
- All coords WGS84 (EPSG:4326), GEOGRAPHY(Point,4326).
- Rating/cleanliness integers 1–5 inclusive; comment max 2000 chars.
- Report types: CLOSED, WRONG_LOCATION, WRONG_INFORMATION, NO_TOILET, DIRTY, NOT_ACCESSIBLE, DUPLICATE, OTHER.
- POST /reviews, POST /reports, POST /uploads/presign, POST /photos require Bearer JWT; GET photos/reviews public.
- Rate limit 10/minute per IP on all community POSTs (slowapi, 429 on exceed).
- Upload max 5MB; allowed content types: image/jpeg, image/png, image/webp.
- Verification promotion rule: UNVERIFIED → COMMUNITY_VERIFIED when review_count >= 3 AND rating >= 3.0 (sets last_verified_at=now).
- Any report sets verification_status=REPORTED (unless already REPORTED or CLOSED).
- Response shapes match spec §13 (review request) and §14 (report request) exactly.

---

### Task 1: Reviews + rating aggregation + verification promotion

**Files:**
- Create: `wc-finder-api/app/models/review.py`
- Create: `wc-finder-api/app/schemas/review.py`
- Create: `wc-finder-api/app/api/routes/reviews.py`
- Create: `wc-finder-api/migrations/versions/0003_reviews.py`
- Modify: `wc-finder-api/app/main.py` (register reviews router)
- Test: `wc-finder-api/tests/test_reviews.py`

**Interfaces:**
- Consumes: `Toilet`, `get_db`, `get_current_user`, `limiter` (existing patterns in `app/api/routes/toilets.py:111-116`).
- Produces: `POST /api/v1/toilets/{id}/reviews -> 201 {id, rating, review_count, verification_status}`, `GET /api/v1/toilets/{id}/reviews -> {items, total}`, `recalc_toilet_rating(db, toilet_id) -> None`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_reviews.py
from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_review_requires_auth():
    r = client.post("/api/v1/toilets/00000000-0000-0000-0000-000000000000/reviews",
                    json={"rating": 5})
    assert r.status_code in (401, 403)

def test_review_rejects_bad_rating():
    from app.schemas.review import ReviewCreate
    import pytest
    from pydantic import ValidationError
    with pytest.raises(ValidationError):
        ReviewCreate(rating=6)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_reviews.py -v` (from `wc-finder-api/`)
Expected: FAIL with "No module named 'app.schemas.review'".

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/models/review.py
import uuid
from datetime import datetime
from sqlalchemy import String, Integer, Text, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base

class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    toilet_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    cleanliness: Mapped[int] = mapped_column(Integer, nullable=True)
    comment: Mapped[str] = mapped_column(Text, nullable=True)
    visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)
```

```python
# wc-finder-api/app/schemas/review.py
from datetime import datetime
from pydantic import BaseModel, Field

class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    cleanliness: int | None = Field(default=None, ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)
    visited_at: datetime | None = None
```

```python
# wc-finder-api/app/api/routes/reviews.py
import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter
from app.models.review import Review
from app.models.toilet import Toilet
from app.schemas.review import ReviewCreate

router = APIRouter(tags=["reviews"])

def recalc_toilet_rating(db: Session, toilet_id: uuid.UUID) -> None:
    agg = db.execute(
        select(func.avg(Review.rating), func.count(Review.id), func.avg(Review.cleanliness))
        .where(Review.toilet_id == toilet_id)
    ).first()
    avg_rating, count, avg_clean = agg
    t = db.get(Toilet, toilet_id)
    t.rating = round(float(avg_rating), 2) if avg_rating is not None else None
    t.review_count = int(count or 0)
    t.cleanliness_score = round(float(avg_clean), 2) if avg_clean is not None else None
    if (t.verification_status == "UNVERIFIED" and t.review_count >= 3
            and (t.rating or 0) >= 3.0):
        t.verification_status = "COMMUNITY_VERIFIED"
        t.last_verified_at = datetime.utcnow()

def _toilet_or_404(db: Session, toilet_id: str) -> Toilet:
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t:
        raise HTTPException(404, "not found")
    return t

@router.post("/toilets/{toilet_id}/reviews", status_code=201)
@limiter.limit("10/minute")
def create_review(request: Request, toilet_id: str, payload: ReviewCreate,
                  user_id: str = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    t = _toilet_or_404(db, toilet_id)
    r = Review(toilet_id=t.id, user_id=user_id, rating=payload.rating,
               cleanliness=payload.cleanliness, comment=payload.comment,
               visited_at=payload.visited_at)
    db.add(r)
    db.flush()
    recalc_toilet_rating(db, t.id)
    db.commit()
    return {"id": str(r.id), "rating": float(t.rating) if t.rating is not None else None,
            "review_count": t.review_count, "verification_status": t.verification_status}

@router.get("/toilets/{toilet_id}/reviews")
def list_reviews(toilet_id: str, limit: int = Query(20, ge=1, le=100),
                 db: Session = Depends(get_db)):
    t = _toilet_or_404(db, toilet_id)
    rows = db.execute(select(Review).where(Review.toilet_id == t.id)
                      .order_by(Review.created_at.desc()).limit(limit)).scalars().all()
    return {"items": [{"id": str(r.id), "rating": r.rating, "cleanliness": r.cleanliness,
                       "comment": r.comment, "created_at": r.created_at.isoformat() if r.created_at else None}
                      for r in rows], "total": len(rows)}
```

Migration `0003_reviews.py`: `op.create_table("reviews", id UUID PK, toilet_id UUID FK toilets.id ondelete CASCADE NOT NULL, user_id String(255) NOT NULL, rating Integer NOT NULL, cleanliness Integer NULL, comment Text NULL, visited_at DateTime(timezone=True) NULL, created_at DateTime(timezone=True) NOT NULL)` + `op.create_index("idx_reviews_toilet", "reviews", ["toilet_id"])`; downgrade drops index + table. Register in `main.py`: `app.include_router(reviews_router, prefix="/api/v1")`.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_reviews.py -v` (from `wc-finder-api/`)
Expected: PASS (2 passed). Then full suite `python -m pytest -q` stays green.

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/models/review.py wc-finder-api/app/schemas/review.py wc-finder-api/app/api/routes/reviews.py wc-finder-api/migrations/versions/0003_reviews.py wc-finder-api/app/main.py wc-finder-api/tests/test_reviews.py
git commit -m "feat: add reviews with rating aggregation"
```

### Task 2: Reports + REPORTED status

**Files:**
- Create: `wc-finder-api/app/models/report.py`
- Create: `wc-finder-api/app/schemas/report.py`
- Create: `wc-finder-api/app/api/routes/reports.py`
- Create: `wc-finder-api/migrations/versions/0004_reports.py`
- Modify: `wc-finder-api/app/main.py` (register reports router)
- Test: `wc-finder-api/tests/test_reports.py`

**Interfaces:**
- Consumes: `Toilet`, `get_db`, `get_current_user`, `limiter`.
- Produces: `POST /api/v1/toilets/{id}/reports -> 201 {id, verification_status}`.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_reports.py
from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_report_requires_auth():
    r = client.post("/api/v1/toilets/00000000-0000-0000-0000-000000000000/reports",
                    json={"type": "CLOSED"})
    assert r.status_code in (401, 403)

def test_report_rejects_bad_type():
    from app.schemas.report import ReportCreate
    import pytest
    from pydantic import ValidationError
    with pytest.raises(ValidationError):
        ReportCreate(type="BOGUS")
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_reports.py -v` (from `wc-finder-api/`)
Expected: FAIL with "No module named 'app.schemas.report'".

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/models/report.py
import uuid
from datetime import datetime
from sqlalchemy import String, Text, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base

class Report(Base):
    __tablename__ = "reports"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    toilet_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    comment: Mapped[str] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OPEN")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)
```

```python
# wc-finder-api/app/schemas/report.py
from typing import Literal
from pydantic import BaseModel, Field

ReportType = Literal["CLOSED", "WRONG_LOCATION", "WRONG_INFORMATION", "NO_TOILET",
                     "DIRTY", "NOT_ACCESSIBLE", "DUPLICATE", "OTHER"]

class ReportCreate(BaseModel):
    type: ReportType
    comment: str | None = Field(default=None, max_length=2000)
```

```python
# wc-finder-api/app/api/routes/reports.py
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.rate_limit import limiter
from app.models.report import Report
from app.models.toilet import Toilet
from app.schemas.report import ReportCreate

router = APIRouter(tags=["reports"])

@router.post("/toilets/{toilet_id}/reports", status_code=201)
@limiter.limit("10/minute")
def create_report(request: Request, toilet_id: str, payload: ReportCreate,
                  user_id: str = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t:
        raise HTTPException(404, "not found")
    rep = Report(toilet_id=t.id, user_id=user_id, type=payload.type, comment=payload.comment)
    db.add(rep)
    if t.verification_status not in ("REPORTED", "CLOSED"):
        t.verification_status = "REPORTED"
    db.commit()
    return {"id": str(rep.id), "verification_status": t.verification_status}
```

Migration `0004_reports.py`: create `reports` table (columns above) + index `idx_reports_toilet` on `toilet_id`; downgrade drops both. Register in `main.py`: `app.include_router(reports_router, prefix="/api/v1")`.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_reports.py -v` then full `python -m pytest -q` green.

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/models/report.py wc-finder-api/app/schemas/report.py wc-finder-api/app/api/routes/reports.py wc-finder-api/migrations/versions/0004_reports.py wc-finder-api/app/main.py wc-finder-api/tests/test_reports.py
git commit -m "feat: add reports with reported status"
```

### Task 3: Uploads presign + photos + MinIO

**Files:**
- Create: `wc-finder-api/app/models/photo.py`
- Create: `wc-finder-api/app/schemas/upload.py`
- Create: `wc-finder-api/app/api/routes/uploads.py`
- Create: `wc-finder-api/migrations/versions/0005_photos.py`
- Modify: `wc-finder-api/app/core/config.py` (add S3 settings)
- Modify: `wc-finder-api/app/main.py` (register uploads router)
- Modify: `wc-finder-api/app/api/routes/toilets.py` (detail photos from DB, add POST/GET photo endpoints or import from uploads router)
- Modify: `wc-finder-api/pyproject.toml` (add boto3)
- Modify: `wc-finder-api/docker-compose.yml` (add minio service + api env)
- Test: `wc-finder-api/tests/test_uploads.py`

**Interfaces:**
- Consumes: `get_settings`, `get_db`, `get_current_user`, `limiter`.
- Produces: `POST /api/v1/uploads/presign -> {upload_url, fields, file_url, expires_in} | 501`, `POST /api/v1/toilets/{id}/photos -> 201 {id}`, `GET /api/v1/toilets/{id}/photos -> {items, total}`, detail `photos` array of urls.

- [ ] **Step 1: Write the failing test**

```python
# wc-finder-api/tests/test_uploads.py
from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_presign_requires_auth():
    r = client.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"})
    assert r.status_code in (401, 403)

def test_presign_501_without_storage(monkeypatch):
    from app.core import config
    monkeypatch.setattr(config.get_settings(), "S3_ENDPOINT", None)
    from app.core.security import create_token
    tok = create_token("u1")
    r = client.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"},
                    headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 501
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_uploads.py -v` (from `wc-finder-api/`)
Expected: FAIL with "No module named 'app.api.routes.uploads'" (router not registered).

- [ ] **Step 3: Write minimal implementation**

```python
# wc-finder-api/app/models/photo.py
import uuid
from datetime import datetime
from sqlalchemy import String, Text, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base

class ToiletPhoto(Base):
    __tablename__ = "toilet_photos"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    toilet_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    thumbnail_url: Mapped[str] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)
```

```python
# wc-finder-api/app/schemas/upload.py
from typing import Literal
from pydantic import BaseModel

ContentType = Literal["image/jpeg", "image/png", "image/webp"]

class PresignRequest(BaseModel):
    content_type: ContentType

class PhotoCreate(BaseModel):
    url: str
```

```python
# wc-finder-api/app/api/routes/uploads.py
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
    return {"upload_url": post["url"], "fields": post["fields"],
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
```

Also: `config.py` add `S3_ENDPOINT: str | None = None`, `S3_BUCKET: str = "wc-finder"`, `S3_ACCESS_KEY: str | None = None`, `S3_SECRET_KEY: str | None = None`, `S3_PUBLIC_URL: str | None = None`. `pyproject.toml` add `"boto3>=1.34"`. `docker-compose.yml` add minio service (`minio/minio server /data --console-address :9001`, ports 9000/9001, env MINIO_ROOT_USER/PASSWORD, healthcheck) + api env `S3_ENDPOINT: http://minio:9000`, `S3_PUBLIC_URL: http://localhost:9000`, `S3_BUCKET: wc-finder`. Migration `0005_photos.py` creates `toilet_photos` + index. Detail route: replace `"photos": []` with urls queried from `toilet_photos` (ACTIVE, this toilet). Register uploads router in `main.py` under `/api/v1`.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_uploads.py -v` then full `python -m pytest -q` green. `pip install boto3` locally if import fails (test path only imports boto3 when S3 configured).

- [ ] **Step 5: Commit**

```bash
git add wc-finder-api/app/models/photo.py wc-finder-api/app/schemas/upload.py wc-finder-api/app/api/routes/uploads.py wc-finder-api/migrations/versions/0005_photos.py wc-finder-api/app/core/config.py wc-finder-api/app/main.py wc-finder-api/app/api/routes/toilets.py wc-finder-api/pyproject.toml wc-finder-api/docker-compose.yml wc-finder-api/tests/test_uploads.py
git commit -m "feat: add uploads presign and photos"
```

### Task 4: E2E verify P1 on Docker

**Files:**
- Modify: none expected (fix fallout only if e2e finds breakage).
- Test: existing suite.

**Interfaces:**
- Consumes: all Tasks 1–3.
- Produces: green `alembic upgrade head` to 0005, passing curl flow, green pytest.

- [ ] **Step 1: Start stack and migrate**

Run: `docker compose up -d --build` (from `wc-finder-api/`), wait for db healthy, then `docker compose exec -T api alembic upgrade head`.
Expected: `current -> 0005 (head)`, no errors.

- [ ] **Step 2: Exercise P1 flow with curl**

```bash
TOKEN=$(curl -s -X POST "localhost:8000/api/v1/auth/anonymous?device_id=p1-e2e" | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")
TID=$(curl -s -X POST localhost:8000/api/v1/toilets -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"latitude":10.7769,"longitude":106.7009,"name":"p1 e2e"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
curl -s -X POST localhost:8000/api/v1/toilets/$TID/reviews -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"rating":5,"cleanliness":4,"comment":"Sach"}'; echo
curl -s -X POST localhost:8000/api/v1/toilets/$TID/reports -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"type":"DIRTY"}'; echo
curl -s localhost:8000/api/v1/toilets/$TID/photos; echo
```

Expected: review 201 with updated rating/review_count; report 201 with REPORTED; photos `{items: [], total: 0}`; presign without MinIO bucket returns 501 (documents storage gap if minio not yet provisioned).

- [ ] **Step 3: Run full pytest green**

Run: `python -m pytest -q` (from `wc-finder-api/`)
Expected: all passed.

- [ ] **Step 4: Commit fallout fixes only (or empty)**

If e2e found breakage, fix and commit with `git commit -m "fix: p1 e2e fallout"`. If clean, no commit needed — report e2e evidence.

## Self-review

- Spec coverage: §13 review → Task 1; §14 report → Task 2; §27 photos table + presign flow → Task 3; verification promotion (§8/§31 freshness) → Task 1 rule + Task 4 e2e; §26 login-gated writes → auth on all POSTs; §29 rate limit → limiter on all POSTs.
- No placeholders: every step has exact code/commands/expected output.
- Type consistency: `recalc_toilet_rating(db, toilet_id: uuid.UUID) -> None`; routers named `reviews_router`/`reports_router`/`uploads_router` in main; migration chain 0003→0004→0005.
