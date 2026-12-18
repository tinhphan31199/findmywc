# Flushy API

Backend FastAPI cho app Flushy: tìm WC gần nhất, chi tiết địa điểm, đánh giá, báo lỗi,
ảnh cộng đồng, tìm địa chỉ, chỉ đường và các tính năng AI (Gemini).

- **Ngôn ngữ:** Python 3.12+
- **Framework:** FastAPI + SQLAlchemy 2 (sync) + Alembic + Pydantic v2
- **Hạ tầng:** PostgreSQL/PostGIS (Docker `db`, port 5433), Redis (6380), MinIO/S3 (9000/9001)
- **Tích hợp optional:** Gemini (`GEMINI_API_KEY`), OpenSearch (`ELASTICSEARCH_URL`),
  Google Sign-In (`GOOGLE_CLIENT_IDS` / `GOOGLE_CLIENT_SECRET_FILE`), SMTP (reset mật khẩu),
  Places/Route (`MAP_PROVIDER=google|goong` + `GOOGLE_PLACES_API_KEY` / `GOONG_API_KEY`).
  Thiếu key thì tính năng tương ứng fail-soft / trả lỗi rõ ràng.

## Chạy nhanh với Docker Compose

```bash
cd wc-finder-api
cp .env.example .env          # điền key thật vào .env, KHÔNG commit
docker compose up -d --build  # lần đầu; sau đó: docker compose up -d
```

| Service | Port host | Ghi chú |
| --- | --- | --- |
| `api` | 8000 | Uvicorn; `./app` và `./migrations` mount live, `./secrets` mount read-only |
| `db` | 5433 | postgis/postgis:15-3.4, user/db mặc định `wc` / `wcfinder` |
| `redis` | 6380 | cache nearby/province (fail-open nếu không có Redis) |
| `minio` | 9000 (API), 9001 (console) | S3-compatible cho ảnh |

Sau khi sửa code trong `app/` hoặc `migrations/`, chỉ cần `docker compose restart api`
(không phải build lại). Chỉ build lại khi đổi `pyproject.toml`/`Dockerfile`.

Khi API start, `lifespan` trong `app/main.py` tự động:
1. Validate cấu hình production (`validate_production_settings`).
2. Chạy `alembic upgrade head` (tự apply migration mới).
3. Tạo bucket S3 nếu có cấu hình.
4. Nếu `SEED_SYNC_ON_STARTUP=true` (mặc định tắt): chạy nền job seed mới nhất
   `fuel_retail_import` (cây xăng + cửa hàng tiện lợi: toilet, ảnh, đánh giá,
   thảo luận, ảnh thảo luận). Các worker cũ (`wcway_import`,
   `google_maps_import`, `province_sync`, `osm_import`) đã tắt khỏi startup,
   chỉ chạy tay qua CLI khi cần.
5. Nếu `ELASTICSEARCH_SYNC_ON_STARTUP=true` (mặc định tắt) và có
   `ELASTICSEARCH_URL`: đồng bộ index Elasticsearch chạy nền.

Kiểm tra:

- API: `http://localhost:8000/api/v1`
- Health: `GET /health` và `GET /api/v1/health`
- Swagger UI: `http://localhost:8000/docs`

## Chạy local (không Docker cho API)

Vẫn nên dùng Docker cho `db`/`redis`/`minio`: `docker compose up -d db redis minio`.

```bash
cd wc-finder-api
python3.12 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Trong container: `docker compose exec api alembic upgrade head` (nếu muốn chạy tay).

## Migrations (Alembic)

- Thư mục `migrations/versions/`, head hiện tại **0015** (`0015_trgm_search_indexes.py`).
- Tạo revision mới: `alembic revision -m "mô tả ngắn"`.
- Xem SQL offline: `alembic upgrade head --sql`.
- Migration mới sẽ tự apply ở lần start API kế tiếp.

## Test & lint

```bash
pytest -q                                   # toàn bộ test trong tests/
ruff check app migrations tests             # lint (E9/F, line-length 100)
```

Test dùng fixture dùng chung trong `tests/conftest.py` (`client`, `auth_override`,
`db_override`, `sqlite_session_factory`); các test chính không gọi mạng thật.

## Workers nhập liệu (CLI)

Chạy trong container (`docker compose exec api python -m ...`) hoặc venv local:

| Lệnh | Chức năng |
| --- | --- |
| `python -m app.workers.wcway_import [--json FILE]` | Import WC từ file JSON wcway trong `app/seeds/` (không `--json` = tất cả file seed) |
| `python -m app.workers.google_maps_import [--json FILE]` | Enrich rating/review/thảo luận/ảnh (kèm ảnh thảo luận gắn `review_id`) từ file crawl Google Maps |
| `python -m app.workers.fuel_retail_import [--json FILE]` | Job đồng bộ bộ data cây xăng + cửa hàng tiện lợi: toilet (`GAS_STATION`/`CONVENIENCE_STORE`), ảnh, đánh giá/thảo luận, ảnh thảo luận; bỏ qua điểm đóng cửa |
| `python -m app.workers.province_sync [--province-code N] [--skip-geocode] [--geocode-wards] [--max-wards N]` | Đồng bộ tỉnh/thành + phường/xã (open-api.vn) và geocode (Nominatim ~1 req/s) |
| `python -m app.workers.osm_import [--bbox S,W,N,E \| --city "Tên" \| --wcway-json FILE \| --provinces ["a,b"]] [--only all\|fuel\|toilets]` | Import WC/trạm xăng từ OpenStreetMap Overpass |

Ghi chú: mặc định startup không tự đồng bộ; chỉ `fuel_retail_import` auto chạy lúc startup
khi bật `SEED_SYNC_ON_STARTUP=true`; các worker cũ vẫn chạy tay qua CLI. `osm_import --provinces` (không truyền tên) chạy lần lượt
34 tỉnh/thành; `province_sync --geocode-wards` chậm (~1 req/s), có thể chạy lại để resume.

## Biến môi trường

Xem đầy đủ trong `.env.example`. Các nhóm chính:

| Nhóm | Biến | Mặc định / ghi chú |
| --- | --- | --- |
| Chung | `ENVIRONMENT` | `development`; production bắt buộc `JWT_SECRET`, `S3_SECRET_KEY`; `CORS_ORIGINS` chỉ cần khi có web client (rỗng = tắt CORS, không chấp nhận `*`) |
| Seed | `SEED_SYNC_ON_STARTUP`, `SEED_OSM_BBOX`, `SEED_OSM_PROVINCES` | `false` (startup không tự sync; bật `true` để chạy `fuel_retail_import`) / OSM vars chỉ dùng cho CLI `osm_import` |
| DB / Cache | `DATABASE_URL`, `REDIS_URL` | `postgresql+psycopg2://wc:wc@localhost:5433/wcfinder`, `redis://localhost:6380/0` |
| Auth | `JWT_SECRET`, `CORS_ORIGINS`, `GOOGLE_CLIENT_IDS`, `GOOGLE_CLIENT_SECRET_FILE` | Secret dev chỉ dùng local; production fail-fast nếu secret chưa đổi; `CORS_ORIGINS` không chấp nhận `*` |
| Storage | `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, `S3_PUBLIC_URL` | Nhận alias `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_S3_PUBLIC_URL` |
| AI | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS` | Model mặc định `gemini-3.5-flash-lite` |
| Search | `ELASTICSEARCH_URL`, `ELASTICSEARCH_SYNC_ON_STARTUP`, `ELASTICSEARCH_USERNAME`, `ELASTICSEARCH_PASSWORD`, `ELASTICSEARCH_VERIFY`, `ELASTICSEARCH_CA_CERT` | Không set URL → no-op, tự fallback PostGIS/ILIKE; `ELASTICSEARCH_SYNC_ON_STARTUP=false` mặc định tắt sync lúc start |
| Mail | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Dùng cho mã reset mật khẩu; thiếu → 503 |
| Places/Route | `MAP_PROVIDER`, `GOOGLE_PLACES_API_KEY`, `GOONG_API_KEY` | `MAP_PROVIDER=google` (mặc định) hoặc `goong` (REST v2: autocomplete, place detail, distance matrix, directions). Goong không có dữ liệu giao thông realtime nên `/route/eta` trả `traffic=false`, `/route/traffic` chỉ trả tổng ETA/khoảng cách và `level=null`. Thiếu key provider → 503 |

Không commit `.env` hay file trong `secrets/` (đã ignore trong `.gitignore`).

## Endpoint chính (`/api/v1`)

- `/toilets` — nearby, duplicates, detail, create (`POST /toilets`)
- `/toilets/{id}/describe` — mô tả Tổng quan bằng Gemini (`toilet_ai.py`); ảnh WC chỉ lấy từ đóng góp cộng đồng
- `/toilets/ai-scan`, `/toilets/{id}/reviews`, `/toilets/{id}/reports`, ảnh cộng đồng (`uploads.py`)
- `/auth` — anonymous, register, login, Google, refresh, forgot, reset
- `/users` — me, me/stats, delete me
- `/provinces`, `/wards` — dữ liệu khu vực
- `/places` — tìm kiếm địa chỉ (Google Places / Goong REST v2); `/route` — chỉ đường, ETA, màu giao thông
- `/health` — healthcheck

## Cấu trúc thư mục

```
wc-finder-api/
├── app/
│   ├── main.py               # FastAPI app, lifespan, middleware, router wiring
│   ├── api/routes/           # health, toilets, toilet_ai, ai_scan, reviews, reports,
│   │                         #   uploads, auth, users, provinces (+wards), places, routing
│   ├── core/                 # config, database, security, passwords, google, mailer,
│   │                         #   cache (Redis), rate_limit (slowapi)
│   ├── models/               # Toilet, Review, Report, ToiletPhoto, User, PasswordReset, Province, Ward
│   ├── repositories/         # toilet_repository (PostGIS queries)
│   ├── schemas/              # Pydantic: toilet, review, report, upload, auth, user
│   ├── services/             # gemini_service, elastic_service, ai_scan_jobs, search_service, text_utils, goong_service
│   ├── seeds/                # JSON seed WC (wcway/Google Maps) + runner.py
│   └── workers/              # wcway_import, google_maps_import, fuel_retail_import, province_sync, osm_import, province_bboxes
├── migrations/               # Alembic 0001–0015
├── tests/                    # pytest + conftest.py
├── alembic.ini
├── docker-compose.yml
├── Dockerfile
├── pyproject.toml            # deps, optional [dev], ruff, pytest
└── .env.example
```
