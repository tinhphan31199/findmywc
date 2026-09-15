# WC Finder — BE MVP P0 Design (2026-09-15)

## 1. Goal & Scope
- Implement BE MVP P0 from `spec.md` §32: `GET /toilets/nearby`, `GET /toilets/{id}`, `POST /toilets` (+ duplicate check §12).
- Stack chốt: FastAPI + SQLAlchemy2 + Alembic + PostgreSQL/PostGIS + Redis + Docker Compose (Approach A chuẩn spec).
- Auth: JWT thật ngay từ đầu (§26): GET public, POST yêu cầu Bearer. `POST /auth/anonymous` (device_id) + `POST /auth/token`, chuẩn bị upgrade Google/Apple sau.
- Data: OSM import thật (Overpass `amenity=toilets`, bbox TP.HCM mặc định) + dedup 30m.

## 2. Architecture
```
wc-finder-api/
├── app/main.py, api/routes/{toilets,auth,health}.py, api/dependencies.py
├── core/{config,security,database}.py
├── models/toilet.py, schemas/toilet.py (+auth)
├── services/{toilet_service,search_service}.py
├── repositories/toilet_repository.py
├── workers/osm_import.py
├── migrations/ (Alembic), tests/, Dockerfile, docker-compose.yml, pyproject.toml
```
Compose: `db: postgis/postgis:15-3.4` (volume pgdata), `redis:7`, `api: python:3.12-slim` (env DATABASE_URL, REDIS_URL, JWT_SECRET).

## 3. Data Model
Bảng `toilets` theo spec §6: id UUID, name, location GEOGRAPHY(Point,4326) NOT NULL + GIST index,
address, source/source_id (OSM/COMMUNITY/ADMIN), toilet_type (§7), gender, is_free, is_open_24h,
opening_hours, wheelchair/baby_changing/bidet/shower, cleanliness_score, rating/review_count,
verification_status (§8, default UNVERIFIED), status, created_at/updated_at/last_verified_at.
Seed OSM: source=OSM, source_id=node|way/{id}.

## 4. API & Flows
- `GET /api/v1/toilets/nearby?lat&lng&radius(→clamp 100–10000, default 2000)&limit(1–100, default 20)&gender&free_only&wheelchair&open_now&sort` → validate → Redis `nearby:{geohash5}:{filters}` TTL 60s → PostGIS `ST_DWithin` + `ST_Distance` → walking_minutes=distance/80 → sort distance → shape §9.
- `GET /api/v1/toilets/{id}` → shape §10 (features, verification, photos=[] P0).
- `POST /api/v1/toilets` (Bearer) → validate coords → duplicate search 30m → 409 + suggestions nếu trùng, else create UNVERIFIED + queue verification (log P0) → 201.
- `GET /api/v1/toilets/duplicates?lat&lng&radius=30` → list candidates.
- Errors: 400 coords/radius invalid, 401 thiếu/invalid JWT cho POST, 404 id, 409 duplicate, 429 rate-limit POST.

## 5. Auth / OSM / Cache / Ranking
- JWT (python-jose, HS256, expiry 30d anon / 60m token): anonymous device login để test nhanh, upgrade path Google/Apple sau, không block GET.
- OSM worker: `python -m app.workers.osm_import --bbox "106.3,10.3,107.1,11.2"` → Overpass → parse tags (name, fee, wheelchair, opening_hours) → normalize → dedup 30m → upsert. Cron daily/weekly (§24).
- Cache Redis TTL 60s (§28), invalidate khi POST create.
- Ranking P0 = distance; giữ chỗ weights §23 (distance 40 / open 20 / rating 15 / verification 15 / freshness 10) cho P1.
- Security: slowapi rate-limit POST (10/min/IP + 30/min/user), Pydantic v2 validation, JWT middleware, image/EXIF để P1.

## 6. Testing & Verify
- pytest + httpx TestClient + test DB PostGIS (service riêng `db_test` hoặc Testcontainers): nearby đúng khoảng cách/sort/filter, detail 404, create 201/409/401, duplicates 30m, OSM normalize unit test.
- Verify: `docker compose up --build`, `alembic upgrade head`, `pytest`, curl 3 API P0 với tọa độ 10.7769,106.7009.

## Self-review
- Không placeholder/TBD; scope gói trong 1 plan (P0, không lẫn reviews/reports/uploads).
- Nhất quán: JWT thật + GET public khớp §26; OSM thật khớp yêu cầu seed; Redis TTL 60s trong khoảng 30–120s §28.
- Không mâu thuẫn kiến trúc ↔ API; dedup 30m dùng chung cho POST và worker.
