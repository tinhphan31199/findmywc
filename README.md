# Flushy — Tìm nhà vệ sinh công cộng

Monorepo gồm app di động và backend API cho **Flushy**: bản đồ tìm WC công cộng gần nhất,
xem chi tiết, chỉ đường, đánh giá, báo lỗi và đóng góp địa điểm mới.

## Thành phần

| Thư mục | Mô tả | Tài liệu |
| --- | --- | --- |
| [`wc-finder-app/`](wc-finder-app/) | App React Native + Expo + TypeScript (Android/iOS) | [wc-finder-app/README.md](wc-finder-app/README.md) |
| [`wc-finder-api/`](wc-finder-api/) | Backend FastAPI + PostgreSQL/PostGIS + Redis + MinIO + Gemini | [wc-finder-api/README.md](wc-finder-api/README.md) |

## Cấu trúc repo

```
findmywc/
├── wc-finder-api/          # FastAPI backend (Python 3.12)
│   ├── app/                # api / core / models / repositories / schemas / services / seeds / workers
│   ├── migrations/         # Alembic 0001–0014 (head 0014)
│   ├── tests/              # pytest (không cần mạng)
│   ├── docker-compose.yml  # postgis + redis + minio + api
│   └── Dockerfile
├── wc-finder-app/          # Expo React Native app
│   └── src/                # screens / components / services / stores / hooks / utils / navigation / typings
├── docs/
│   ├── design/             # File thiết kế (pencil-welcome.pen)
│   └── superpowers/        # plans/ + specs/ theo từng giai đoạn
├── spec.md                 # Spec sản phẩm (MVP)
├── specbuild.md            # Spec build/CI
├── specgemini.md           # Spec tích hợp Gemini
└── .github/workflows/ci.yml  # CI: ruff + pytest (api), tsc (app)
```

## Chạy nhanh

Backend (chi tiết trong [wc-finder-api/README.md](wc-finder-api/README.md)):

```bash
cd wc-finder-api
cp .env.example .env          # điền key thật vào .env (không commit)
docker compose up -d          # db (5433) + redis (6380) + minio (9000) + api (8000)
# API:     http://localhost:8000/api/v1
# Swagger: http://localhost:8000/docs
```

App (chi tiết trong [wc-finder-app/README.md](wc-finder-app/README.md)):

```bash
cd wc-finder-app
npm install
EXPO_PUBLIC_API_URL=http://localhost:8000/api/v1 npx expo start
```

## Kiểm tra

```bash
# Backend
cd wc-finder-api
pip install -e ".[dev]"
ruff check app migrations tests
pytest -q

# App
cd wc-finder-app
npm run tsc
```

CI chạy đúng các lệnh trên cho mọi push / pull request.
