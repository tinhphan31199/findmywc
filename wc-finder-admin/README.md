# WC Finder Admin API

Backend quản trị WC Finder viết bằng ASP.NET Core (.NET 10), dùng chung PostgreSQL/PostGIS với
FastAPI và cung cấp API cho `wc-finder-admin` (Next.js).

## Thành phần

- Xác thực JWT cho quản trị viên: access token 20 phút, refresh token 7 ngày (xoay vòng, thu hồi khi đổi mật khẩu/vô hiệu hoá tài khoản).
- Phân quyền theo 4 vai trò `SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `VIEWER`.
- Nghiệp vụ: dashboard, CRUD/kiểm duyệt WC (chặn tạo trùng trong bán kính 30m), CRUD bãi đỗ xe, upload & kiểm duyệt ảnh (lọc EXIF/metadata trước khi lưu), hàng đợi báo cáo (cập nhật kèm trạng thái/xác minh WC), đánh giá kèm ảnh, người dùng (chỉ đọc), tỉnh/phường, import/export CSV, quản trị viên, audit log.
- Migration khởi động tự tạo `admin_users`, `admin_refresh_tokens`, `admin_audit_logs`; không tạo/sửa schema nghiệp vụ của FastAPI.
- Tích hợp ngoài DB đều fail-soft với side effect tự động (log cảnh báo, không làm request thất bại):
  - Redis: `INCR nearby:ver`, `SCAN+DEL` các key `provinces:*`, `wards:*`.
  - OpenSearch (tùy chọn): tạo index `toilets`, cập nhật mapping `ward`/`landmarks` (analyzer tiếng Việt `vi_fold`), index/delete document theo schema tương đương FastAPI.
  - S3/MinIO (tùy chọn): lưu ảnh upload key `toilets/<uuid>.<ext>` sau khi loại bỏ metadata, xoá object khi xoá WC.
  - Ảnh minh hoạ Góc tiện ích: 5 ảnh WebP nằm trong BE (`wc-finder-api/app/assets/affiliate_art`), BE tự đồng bộ nền lên S3 (key `affiliate/art/<KEY>.webp`) mỗi lần khởi động (`AFFILIATE_ART_SYNC_ON_STARTUP`, fail-soft); admin hiển thị qua BFF `/api/media/affiliate-art/<KEY>.webp` (proxy tới FastAPI `/api/v1/photos/view`).
- Đồng bộ OpenSearch toàn bộ (thủ công): `POST /api/admin/toilets/reindex` (quyền `import.run`) đọc toàn bộ WC theo keyset từ DB, cập nhật mapping hiện có, bulk index 500 tài liệu/lô gồm cả `ward`/`landmarks`, refresh index và trả `{indexed, batches, syncedAt}`. Khác với side effect fail-soft, lỗi được báo rõ: `503` khi chưa cấu hình `ELASTICSEARCH_URL`, `502` khi OpenSearch lỗi; mỗi lần chạy ghi audit `toilet.reindex`.

## Yêu cầu

- .NET SDK 10.
- PostgreSQL/PostGIS có schema của `wc-finder-api` (local dùng service `db` trong `wc-finder-api/docker-compose.yml`, cổng `5433`).
- Redis, OpenSearch, S3/MinIO là tùy chọn.

## Cấu hình

Sao chép `.env.example` thành `.env` (không commit) rồi điền giá trị. `.NET` không tự đọc `.env`;
nạp bằng `set -a; source .env; set +a` hoặc đặt biến môi trường trực tiếp.

| Biến | Mặc định | Ghi chú |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql+psycopg2://wc:wc@localhost:5433/wcfinder` | Tự chuẩn hoá sang định dạng Npgsql; dùng chung DB với FastAPI |
| `REDIS_URL` | `redis://localhost:6380/0` | Hỗ trợ `redis://`/`rediss://`; rỗng để tắt |
| `ADMIN_JWT_SECRET` | secret dev mặc định | Bắt buộc ≥ 32 ký tự; production fail-fast nếu thiếu hoặc dùng secret dev |
| `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` | trống | Chỉ tạo `SUPER_ADMIN` đầu tiên khi `admin_users` rỗng; mật khẩu ≥ 12 ký tự; phải đủ cả hai |
| `ADMIN_DB_MIGRATE_ON_START` | `true` | Chạy migration bảng admin lúc khởi động |
| `ADMIN_CORS_ORIGINS` | rỗng | Danh sách origin cách nhau dấu phẩy; không cần khi Next gọi server-to-server |
| `ASPNETCORE_URLS` | `http://localhost:5121` theo launch profile | Đặt `http://localhost:5080` cho local theo tài liệu |
| `ELASTICSEARCH_URL` | trống | Tùy chọn OpenSearch; chỉ cần 1 URL, không cần user/pass |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET` | trống | Tùy chọn S3/MinIO; hỗ trợ alias `S3_*` |

Không dùng chung `JWT_SECRET` của FastAPI cho `ADMIN_JWT_SECRET`.

## Chạy local

Từ thư mục gốc monorepo, khởi động DB/Redis (và MinIO nếu cần) bằng compose có sẵn rồi chạy API:

```bash
cd wc-finder-api
docker compose up -d db redis minio
cd ../wc-finder-admin

cp .env.example .env          # điền ADMIN_BOOTSTRAP_* nếu muốn tự tạo SUPER_ADMIN
set -a; source .env; set +a
ASPNETCORE_URLS=http://localhost:5080 \
  dotnet run --project wc-finder-admin-server/WcFinderAdmin.Api --no-launch-profile
```

Kiểm tra nhanh: `curl http://localhost:5080/health` trả `{"status":"ok","service":"wc-finder-admin-api"}`.
Lần khởi động đầu tiên cần `wc-finder-api` đã chạy migration schema nghiệp vụ (`toilets`, `parkings`, `reviews`, `reports`, `photos`, `users`, `provinces`, `wards`).

Bootstrap chỉ chạy khi bảng `admin_users` rỗng. Nếu chưa cấu hình biến bootstrap, API vẫn chạy nhưng
ghi cảnh báo và không có tài khoản đăng nhập; hãy cấu hình rồi khởi động lại (hoặc chạy migration DB
và tạo tài khoản qua quy trình bootstrap).

## Docker (gộp API + giao diện admin)

`Dockerfile` đóng gói cả API .NET và Next.js admin (standalone) trong một image. Khi container chạy:

- Cổng `8080` phục vụ giao diện admin (Next.js + BFF).
- API .NET chỉ lắng nghe nội bộ `127.0.0.1:5080`; BFF gọi API qua mạng nội bộ container.

Build từ thư mục `wc-finder-admin` (context gồm `wc-finder-admin-client` và `wc-finder-admin-server`):

```bash
cd wc-finder-admin
docker build -t wc-finder-admin .
docker run --rm -p 8080:8080 --env-file .env wc-finder-admin
```

Mở `http://localhost:8080`. Biến cần cấu hình: `DATABASE_URL`, `REDIS_URL` (nếu DB/Redis ở host
thì trỏ `host.docker.internal`), `ADMIN_JWT_SECRET`, `ADMIN_BOOTSTRAP_EMAIL/PASSWORD` (lần đầu),
`WC_FINDER_API_URL` (địa chỉ FastAPI nhìn từ container) và `ADMIN_COOKIE_SECURE` (`false` khi
truy cập bằng HTTP local, `true` cho HTTPS/production).

## Vai trò và quyền

| Vai trò | Quyền chính |
| --- | --- |
| `VIEWER` | `dashboard.read`, `toilets.read`, `parkings.read`, `reports.read`, `reviews.read`, `provinces.read` |
| `MODERATOR` | Thêm `toilets.moderate`, `photos.moderate`, `reports.write`, `reviews.delete`, `users.read` |
| `ADMIN` | Thêm `toilets.write`, `toilets.delete`, `parkings.write`, `parkings.delete`, `provinces.write`, `import.run`, `export.run`, `audit.read` |
| `SUPER_ADMIN` | Toàn bộ quyền trên + `admins.manage` |

Backend tự kiểm tra quyền ở từng endpoint; frontend chỉ ẩn/hiện nút theo cùng ma trận.
Tài khoản đang đăng nhập không thể tự vô hiệu hoá hoặc tự đổi vai trò; hệ thống chặn thao tác làm mất
`SUPER_ADMIN` hoạt động cuối cùng. Đặt lại mật khẩu hoặc vô hiệu hoá tài khoản sẽ thu hồi refresh token.

## Nhóm endpoint

Tiền tố chung `/api/admin` (trừ `/health`):

- Auth: `POST /auth/login`, `/auth/refresh`, `/auth/logout`; `GET/PATCH /auth/me`; `POST /auth/change-password`.
- `GET /dashboard`.
- `/toilets` (list, detail, create, update, delete, status), `/toilets/export`, `POST /toilets/import?dryRun=`, `POST /toilets/reindex` (đồng bộ toàn bộ OpenSearch, quyền `import.run`).
- `/parkings` (list, detail, create, update, delete).
- `/affiliate/categories`, `/affiliate/providers`, `/affiliate/products` (quản trị Góc tiện ích, quyền `affiliate.read`/`affiliate.write`/`affiliate.delete`).
- `GET /affiliate/products/import-template` (xuất mẫu `.xlsx` 4 sheet: Sản phẩm, Hướng dẫn, Danh mục và NCC, Sản phẩm hiện có), `POST /affiliate/products/import?dryRun=true|false` (kiểm tra trước hoặc nhập thật, tối đa 5MB/5.000 dòng, ghi transaction và audit `affiliate.product.import`). Mẫu tĩnh tham khảo: `templates/wc-finder-affiliate-products-template.xlsx`.
- `/toilets/{id}/photos`, `PATCH /photos/{id}`.
- `/reports`, `PATCH /reports/{id}`.
- `/reviews`, `DELETE /reviews/{id}`.
- `/users`, `/users/{id}`.
- `/provinces`, `/provinces/{code}`, `/provinces/{code}/wards`, `/wards/{code}`.
- `/admins` (chỉ `admins.manage`), `POST /admins/{id}/reset-password`.
- `/audit-logs`, `/audit-logs/entities/{entityType}/{entityId}`.

## Kiểm tra

```bash
cd wc-finder-admin
dotnet build WcFinderAdmin.slnx
dotnet test WcFinderAdmin.slnx --no-build
```

Unit test dùng xUnit và không cần mạng/DB. Chạy toàn bộ chuỗi kiểm tra (bao gồm frontend) theo
`wc-finder-admin/README.md`.
