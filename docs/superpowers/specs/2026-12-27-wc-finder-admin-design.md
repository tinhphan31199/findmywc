# Design — WC Finder Admin (Next.js + .NET 10)

Ngày: 2026-12-27
Trạng thái: Approved (Next.js admin + backend .NET mới, không làm push notification)
Dự án mới:
- `wc-finder-admin-api/` — ASP.NET Core .NET 10, cổng `5080`
- `wc-finder-admin/` — Next.js 16 App Router, cổng `3000`

## 1. Mục tiêu

Trang quản trị nội bộ cho Flushy/WC Finder: quản lý WC, ảnh, báo cáo, đánh giá,
người dùng (chỉ xem), khu vực hành chính, import/export CSV, tài khoản admin
nhiều vai trò và nhật ký thao tác.

## 2. Phạm vi / Phi mục tiêu

Trong phạm vi:
- Backend .NET 10 mới kết nối trực tiếp PostgreSQL dùng chung với `wc-finder-api`.
- Auth admin riêng (JWT + refresh token), RBAC 4 vai trò, audit log.
- Dashboard, WC CRUD + ảnh, báo cáo, đánh giá, người dùng, tỉnh/phường, CSV, admin, audit.
- Next.js BFF giữ token trong cookie HttpOnly; giao diện tiếng Việt.

Ngoài phạm vi:
- Push notification (đã chốt không làm).
- Thay đổi API mobile/FastAPI hoặc Alembic hiện có.
- Import/export đánh giá, ảnh, báo cáo (chỉ CSV WC).
- Phân quyền tuỳ biến theo từng permission; dùng 4 vai trò cố định.

## 3. Kiến trúc

```text
Browser (Next.js :3000)
  ├─ /login, /dashboard, /toilets, /reports, /reviews, /users,
  │  /provinces, /import-export, /admins, /audit
  ├─ /api/auth/*        -> set/clear cookie + gọi .NET /auth/login|refresh|logout
  ├─ /api/admin/*       -> proxy có xác thực tới .NET :5080 (Bearer nội bộ)
  └─ /api/media/photos  -> proxy tới FastAPI /api/v1/photos/view

.NET 10 Admin API (:5080)
  ├─ Dapper + Npgsql  -> PostgreSQL dùng chung (bảng toilets, reviews, reports, ...)
  ├─ admin_* tables   -> admin_users, admin_refresh_tokens, admin_audit_logs
  ├─ Redis            -> INCR nearby:ver; SCAN+DEL provinces:*/wards:*
  ├─ OpenSearch       -> index/delete document cùng schema index "toilets" (optional)
  └─ S3               -> upload ảnh key toilets/<uuid>.<ext> (optional)
```

FastAPI không bị sửa. Ảnh WC hiển thị qua proxy Next.js để trình duyệt chỉ giao
tiếp với origin của admin. Các tích hợp Redis/OpenSearch/S3 đều fail-soft sau khi
transaction DB đã commit.

## 4. Dữ liệu admin (migration riêng của .NET)

Migration SQL nhúng trong assembly, chạy tuần tự khi startup (có bảng
`admin_schema_migrations`), bọc trong transaction; không đụng Alembic.

| Bảng | Cột chính |
| --- | --- |
| `admin_users` | `id uuid pk`, `email varchar(255) unique`, `name varchar(255)`, `password_hash text`, `role varchar(30)`, `is_active bool`, `created_at`, `updated_at`, `last_login_at` |
| `admin_refresh_tokens` | `id uuid pk`, `admin_user_id uuid fk cascade`, `token_hash varchar(64) unique`, `expires_at`, `revoked_at`, `created_at`, `ip`, `user_agent` |
| `admin_audit_logs` | `id bigserial pk`, `admin_user_id uuid null`, `admin_email`, `action varchar(80)`, `entity_type varchar(50)`, `entity_id varchar(64)`, `summary text`, `metadata jsonb`, `ip`, `user_agent`, `created_at` |

Vai trò: `SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `VIEWER`.
Permission nội bộ: `dashboard.read`, `toilets.read`, `toilets.write`,
`toilets.delete`, `toilets.moderate`, `photos.moderate`, `reports.read`,
`reports.write`, `reviews.read`, `reviews.delete`, `users.read`, `provinces.read`,
`provinces.write`, `import.run`, `export.run`, `admins.manage`, `audit.read`.

| Permission | SUPER_ADMIN | ADMIN | MODERATOR | VIEWER |
| --- | --- | --- | --- | --- |
| `dashboard.read`, `toilets.read`, `reports.read`, `reviews.read` | x | x | x | x |
| `provinces.read` | x | x | x | x |
| `toilets.moderate`, `photos.moderate`, `reports.write`, `reviews.delete` | x | x | x | |
| `users.read` | x | x | x | |
| `toilets.write`, `toilets.delete` | x | x | | |
| `provinces.write`, `import.run`, `export.run` | x | x | | |
| `audit.read` | x | x | | |
| `admins.manage` | x | | | |

## 5. Auth & bảo mật

- Mật khẩu hash bằng ASP.NET Core Identity `PasswordHasher<AdminUser>`.
- JWT access token 20 phút, ký `ADMIN_JWT_SECRET` riêng (khác `JWT_SECRET` của
  FastAPI), issuer/audience cố định `wc-finder-admin`. Mỗi request xác thực JWT rồi
  đọc lại `admin_users` để kiểm tra `is_active` và role hiện tại (thu hồi/hạ quyền
  có hiệu lực ngay).
- Refresh token 32 byte ngẫu nhiên, DB chỉ lưu SHA-256, hạn 7 ngày, xoay vòng mỗi
  lần refresh; logout thu hồi token hiện tại; đổi/reset mật khẩu thu hồi tất cả.
- Bootstrap: nếu `admin_users` rỗng và có `ADMIN_BOOTSTRAP_EMAIL` +
  `ADMIN_BOOTSTRAP_PASSWORD` (>= 12 ký tự) thì tạo `SUPER_ADMIN` khi startup.
- Rate limit login theo IP + email (5 lần / 5 phút); thông báo lỗi chung chung.
- Chặn tự vô hiệu hoá/hạ quyền chính mình và không cho phép mất `SUPER_ADMIN` active
  cuối cùng; email admin unique (lowercase).
- Next.js giữ token trong cookie `wc_admin_at`, `wc_admin_rt`: `HttpOnly`,
  `SameSite=Lax`, `Secure` khi production, `Path=/`. BFF kiểm tra `Origin` cùng
  origin cho request ghi (CSRF), tự refresh khi access token hết hạn (decode `exp`
  hoặc nhận 401 rồi thử lại một lần với body đã buffer), xoá cookie nếu refresh thất bại.
- `.NET` chỉ nhận Bearer JWT; không nhận cookie. Secret và URL nội bộ chỉ nằm ở
  server Next.js/.NET, không nhúng vào bundle trình duyệt.

## 6. Domain rules

### 6.1 WC
- Trường: `name`, `address`, `content`, `latitude`, `longitude`, `toilet_type`
  (`PUBLIC|MALL|RESTAURANT|CAFE|CONVENIENCE_STORE|GAS_STATION|TRANSPORT|PARK|HOSPITAL|OTHER`),
  `gender` (`MALE|FEMALE|UNISEX|rỗng`), `is_free`, `is_open_24h`, `opening_hours`,
  `opening_time`/`closing_time` (`HH:MM`), `wheelchair`, `baby_changing`, `bidet`,
  `shower`, `source`, `source_id`, `status` (`ACTIVE|HIDDEN`), `verification_status`
  (`UNVERIFIED|COMMUNITY_VERIFIED|ADMIN_VERIFIED|REPORTED|CLOSED`),
  `rating`, `cleanliness_score`, `review_count`.
- Toạ độ lưu `location geography(Point,4326)` bằng
  `ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography`; đọc bằng
  `ST_Y(location::geometry)` / `ST_X(location::geometry)`.
- Tạo mới: `source` mặc định `COMMUNITY`, `status=ACTIVE`,
  `verification_status=UNVERIFIED`; `created_by = "admin:<id>"`; `created_at`/`updated_at`
  lấy giờ UTC không timezone (khớp kiểu cột FastAPI).
- Nếu có `opening_hours` dạng `HH:MM-HH:MM` mà thiếu `opening_time`/`closing_time`
  thì parse tương tự FastAPI; `is_open_24h=true` cho phép bỏ trống giờ.
- Cập nhật: ghi đè các trường gửi lên, cập nhật `updated_at`; giữ nguyên
  `created_by`/`created_at`.
- Xoá cứng: xoá toilet; DB cascade xoá reviews/reports/photos; best-effort xoá S3
  object cho các ảnh có key `toilets/...`; xoá document OpenSearch.
- Rating tổng hợp khi tạo/sửa cho phép nhập tay `rating`, `cleanliness_score`,
  `review_count`; khi xoá review luôn tính lại từ bảng reviews.

### 6.2 Ảnh
- Danh sách ảnh lấy theo toilet (gồm ảnh địa điểm `review_id NULL` và ảnh thảo luận).
- Upload: multipart ≤ 5MB, chỉ JPEG/PNG/WEBP (kiểm magic bytes), lưu S3 key
  `toilets/<uuid>.<ext>`, DB `url=key`, `thumbnail_url=NULL`, `user_id="admin:<id>"`,
  `review_id=NULL`, `status=ACTIVE`.
- Ẩn/khôi phục/xoá là đổi `status` (`ACTIVE|HIDDEN|DELETED`); FastAPI
  `/photos/view` chỉ trả ảnh `ACTIVE` nên ảnh ẩn/xoá biến mất khỏi app ngay.
- Trình bày: URL tuyệt đối dùng trực tiếp; key tương đối đi qua proxy Next
  `/api/media/photos?key=...&size=thumb|full`.
- Xoá review sẽ chuyển ảnh thảo luận của review đó sang `DELETED` trước khi xoá
  review (tránh ảnh mồ côi thành ảnh địa điểm).

### 6.3 Báo cáo
- Danh sách kèm tên/địa chỉ WC, lọc `status`, `type`, `toilet_id`, `q`, phân trang.
- Cập nhật trạng thái: `OPEN -> RESOLVED|DISMISSED`, mở lại `-> OPEN`; ghi chú
  xử lý lưu trong `admin_audit_logs.metadata.note` (không thêm cột vào bảng reports).
- Lịch sử xử lý của báo cáo lấy từ audit log `entity_type='report'`, `entity_id=id`.
- Không tự động đổi trạng thái WC khi xử lý báo cáo; UI gợi ý thao tác nhanh gọi
  endpoint cập nhật WC riêng.

### 6.4 Đánh giá & người dùng
- Danh sách review lọc theo WC, rating, `q`, phân trang; kèm tên WC.
- Xoá review: ẩn ảnh thảo luận, xoá review, tính lại `rating` (AVG round 2),
  `review_count`, `cleanliness_score` (AVG round 2); nếu toilet `UNVERIFIED` và có
  ≥ 3 user khác nhau đánh giá với rating trung bình ≥ 3.0 thì chuyển
  `COMMUNITY_VERIFIED` + `last_verified_at=now`.
- Người dùng: danh sách `users` (tài khoản đã đăng ký) kèm số review/ảnh/báo cáo;
  chi tiết gồm thông tin cơ bản và 10 hoạt động gần nhất. Không sửa/xoá user.
- User ID ẩn danh (UUID v5) có thể xuất hiện trên review/báo cáo nhưng không có
  record trong `users`; API trả nguyên ID, UI hiển thị rút gọn.

### 6.5 Tỉnh/phường
- CRUD `provinces` (code int thủ công, name, codename, division_type, phone_code,
  latitude, longitude) và `wards` (code int, name, codename, division_type,
  province_code, latitude, longitude).
- Không cho xoá tỉnh còn phường (409); không cho trùng code (409).
- Sau mỗi thay đổi: `SCAN` + `DEL` các key Redis `provinces:*`, `wards:*` (fail-soft).

### 6.6 Import/Export CSV
- Export theo cùng bộ lọc danh sách WC (không phân trang), UTF-8 BOM, header cố định:
  `id,name,latitude,longitude,address,content,toilet_type,gender,is_free,is_open_24h,opening_hours,opening_time,closing_time,wheelchair,baby_changing,bidet,shower,source,source_id,status,verification_status,rating,cleanliness_score,review_count`.
- Ô text bắt đầu bằng `=`, `+`, `-`, `@` được thêm dấu `'` khi export để chặn
  formula injection; import bỏ dấu `'` đó nếu có.
- Import multipart CSV ≤ 5MB, ≤ 10.000 dòng; hỗ trợ BOM, field có ngoặc kép/xuống dòng.
  Cột bắt buộc: `latitude`, `longitude`. Enum/giờ/boolean phải hợp lệ; giờ `HH:MM`.
- Khớp bản ghi để cập nhật: theo `id` nếu có (id phải tồn tại, nếu không báo lỗi);
  nếu không có `id` thì theo cặp `source + source_id` (khi `source_id` khác rỗng);
  còn lại là tạo mới. Trùng khoá trong cùng file hoặc khớp 2 WC khác nhau -> lỗi.
- Khi cập nhật, ô trống của `source`, `status`, `verification_status` giữ giá trị cũ;
  các ô trống khác thành `NULL`. Khi tạo mới, mặc định `source=COMMUNITY`,
  `status=ACTIVE`, `verification_status=UNVERIFIED`.
- `dryRun=true` (mặc định khi kiểm tra): chỉ validate và trả `{totalRows, creates,
  updates, errors:[{row, field?, message}]}`. Nếu có bất kỳ lỗi nào thì không ghi
  dòng nào. Khi `dryRun=false` và hợp lệ: ghi toàn bộ trong một transaction, trả
  số dòng tạo/cập nhật; invalidate cache + reindex các WC bị ảnh hưởng sau commit.

## 7. API .NET (`/api/admin`)

Tất cả trả JSON; lỗi dùng ProblemDetails `{title, status, detail}` (tiếng Việt).
Danh sách phân trang trả `{items, total, page, pageSize}`.

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/auth/login` | public | Đăng nhập, trả access/refresh token + admin |
| POST | `/auth/refresh` | public | Xoay vòng refresh token |
| POST | `/auth/logout` | public (refresh token) | Thu hồi refresh token |
| GET | `/auth/me` | đã đăng nhập | Thông tin admin + permissions |
| PATCH | `/auth/me` | đã đăng nhập | Đổi tên |
| POST | `/auth/change-password` | đã đăng nhập | Đổi mật khẩu, thu hồi session khác |
| GET | `/dashboard` | `dashboard.read` | Chỉ số tổng quan + gần đây |
| GET | `/toilets` | `toilets.read` | Tìm/lọc/phân trang/sắp xếp |
| GET | `/toilets/{id}` | `toilets.read` | Chi tiết + ảnh + review + báo cáo |
| POST | `/toilets` | `toilets.write` | Tạo WC |
| PUT | `/toilets/{id}` | `toilets.write` | Cập nhật WC |
| DELETE | `/toilets/{id}` | `toilets.delete` | Xoá cứng WC |
| POST | `/toilets/{id}/status` | `toilets.moderate` | Đổi `status`/`verification_status` |
| GET | `/toilets/export` | `export.run` | Tải CSV theo bộ lọc |
| POST | `/toilets/import?dryRun=true|false` | `import.run` | Kiểm tra/nhập CSV |
| POST | `/toilets/{id}/photos` | `toilets.write` | Upload ảnh (multipart) |
| PATCH | `/photos/{id}` | `photos.moderate` | Đổi `status` ảnh |
| GET | `/reports` | `reports.read` | Danh sách báo cáo + lọc |
| PATCH | `/reports/{id}` | `reports.write` | Đổi trạng thái + ghi chú |
| GET | `/reviews` | `reviews.read` | Danh sách đánh giá + lọc |
| DELETE | `/reviews/{id}` | `reviews.delete` | Xoá đánh giá + tính lại rating |
| GET | `/users` | `users.read` | Danh sách user đã đăng ký |
| GET | `/users/{id}` | `users.read` | Chi tiết + hoạt động |
| GET/POST | `/provinces` | `provinces.read` / `provinces.write` | Danh sách / tạo tỉnh |
| PUT/DELETE | `/provinces/{code}` | `provinces.write` | Sửa / xoá tỉnh |
| GET/POST | `/provinces/{code}/wards` | `provinces.read` / `provinces.write` | Danh sách / tạo phường |
| PUT/DELETE | `/wards/{code}` | `provinces.write` | Sửa / xoá phường |
| GET/POST | `/admins` | `admins.manage` | Danh sách / tạo admin |
| PATCH | `/admins/{id}` | `admins.manage` | Sửa tên, role, `is_active` |
| POST | `/admins/{id}/reset-password` | `admins.manage` | Reset mật khẩu + thu hồi session |
| GET | `/audit-logs` | `audit.read` | Nhật ký thao tác + lọc/phân trang |
| GET | `/audit-logs/entities/{entityType}/{entityId}` | `audit.read` | Lịch sử của 1 đối tượng |

Mọi thao tác ghi đều tạo audit log trong cùng transaction (actor, action, entity,
summary, metadata, IP, user-agent). Không ghi mật khẩu/token vào audit.

## 8. Side effect & đồng bộ

| Sự kiện | Redis | OpenSearch (optional) | S3 (optional) |
| --- | --- | --- | --- |
| Tạo/sửa/xoá/đổi trạng thái WC | `INCR nearby:ver` | index hoặc delete doc `toilets` | xoá object khi xoá WC |
| Upload/ẩn/khôi phục/xoá ảnh | `INCR nearby:ver` | reindex WC | upload object |
| Xoá review | `INCR nearby:ver` | reindex WC | — |
| Sửa tỉnh/phường | `SCAN+DEL provinces:*`, `wards:*` | — | — |

- Redis dùng `REDIS_URL` (hỗ trợ dạng `redis://[:pass@]host:port/db`).
- OpenSearch dùng `ELASTICSEARCH_URL`, `ELASTICSEARCH_USERNAME`,
  `ELASTICSEARCH_PASSWORD`, `ELASTICSEARCH_VERIFY`; tạo index `toilets` với mapping
  tương đương FastAPI nếu chưa có; doc gồm các trường trong `SYNC_SQL` của FastAPI.
- S3 dùng `AWS_ENDPOINT_URL_S3`/`S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`/`S3_ACCESS_KEY`,
  `AWS_SECRET_ACCESS_KEY`/`S3_SECRET_KEY`, `AWS_REGION`/`S3_REGION`, `S3_BUCKET`.
- Mọi lỗi tích hợp ngoài DB đều log cảnh báo, không làm request thất bại.

## 9. Cấu hình

.NET (`wc-finder-admin-api/.env.example` hoặc biến môi trường):
- `DATABASE_URL` (chấp nhận `postgresql+psycopg2://...`, tự chuẩn hoá sang Npgsql),
  `REDIS_URL`, `ADMIN_JWT_SECRET` (bắt buộc ≥ 32 ký tự, production fail-fast).
- `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` (chỉ dùng khi chưa có admin).
- `ADMIN_CORS_ORIGINS` (mặc định rỗng — không cần vì Next gọi server-to-server),
  `ADMIN_DB_MIGRATE_ON_START=true`.
- `S3_*`/`AWS_*`, `ELASTICSEARCH_*` như trên (tùy chọn).
- `ASPNETCORE_URLS=http://localhost:5080`.

Next.js (`wc-finder-admin/.env.local.example`):
- `ADMIN_API_URL=http://localhost:5080` (server-only).
- `WC_FINDER_API_URL=http://localhost:8000` (server-only, cho proxy ảnh).
- `ADMIN_COOKIE_SECURE=false` cho dev (production đặt true).
- `NEXT_PUBLIC_APP_NAME=Flushy Admin`.

## 10. Giao diện Next.js

Định hướng “Flushy Ops Console”:
- Bảng màu: giấy ấm `#F6F4EE`, mực `#102A2B`, teal đậm `#083F42`, teal thương
  hiệu `#087F83`, cam `#D98A2B`, đỏ san hô `#D25A44`, xanh rêu `#4E7D5B`.
- Font: `Lora` cho tiêu đề trang, `Be Vietnam Pro` cho UI, `JetBrains Mono` cho
  toạ độ/mã/số liệu nhỏ.
- Sidebar teal đậm có “ops rail” trạng thái; thanh trên hiển thị admin + role + đăng
  xuất; dashboard dạng bảng điều phối với dải số liệu và danh sách cần xử lý.
- Bảng dữ liệu có filter dính đầu trang, chip trạng thái, phân trang; form có lỗi
  inline; dialog xác nhận cho thao tác phá huỷ; toast phản hồi; skeleton/empty/error
  bằng tiếng Việt.
- Responsive từ desktop tới tablet; focus ring rõ ràng, hỗ trợ bàn phím.

Trang:
- `/login`: đăng nhập.
- `/dashboard`: chỉ số + báo cáo mở + WC cập nhật gần đây.
- `/toilets`: danh sách/lọc/tìm, nút tạo mới, export nhanh.
- `/toilets/new`, `/toilets/[id]`: form WC + bản đồ Leaflet/OSM chọn toạ độ
  (dynamic import, không SSR) + ảnh + review + báo cáo liên quan.
- `/reports`: hàng đợi báo cáo, xử lý kèm ghi chú, xem lịch sử.
- `/reviews`: danh sách đánh giá, xoá kèm xác nhận.
- `/users`, `/users/[id]`: danh sách + chi tiết hoạt động.
- `/provinces`: tỉnh và phường theo tỉnh được chọn.
- `/import-export`: export theo lọc; import CSV với bước kiểm tra trước khi ghi.
- `/admins`: quản lý tài khoản admin (chỉ `SUPER_ADMIN`).
- `/audit`: nhật ký thao tác.
- Menu tài khoản: đổi tên/mật khẩu.

## 11. Kiểm thử & nghiệm thu

- .NET: `dotnet build`, `dotnet test` (xUnit) cho permission map, password/JWT,
  refresh rotation, CSV parser/validator (BOM, quote, xuống dòng, enum, trùng khoá,
  upsert, dry-run), domain rules; integration test repository khi có
  `ADMIN_TEST_DATABASE_URL` (bỏ qua nếu không có).
- Next.js: `npm run typecheck`, `npm run lint`, unit test logic BFF/cookie/format/
  permission, `npm run build`.
- Chạy thật local: PostgreSQL/Redis/MinIO từ `wc-finder-api/docker-compose.yml`
  (không build image), seed vài WC/review/report mẫu trên DB local, chạy .NET + Next,
  đăng nhập và kiểm tra các luồng chính bằng trình duyệt: dashboard, tạo/sửa/ẩn WC,
  upload ảnh, xử lý báo cáo, xoá review, CRUD tỉnh/phường, import/export CSV,
  quản lý admin, audit.
- Không chạy `docker build`, không commit/push (theo ràng buộc hiện tại).

## 12. Rủi ro / quyết định

- .NET lặp lại một phần logic FastAPI (rating, cache key, ES mapping); giảm rủi ro
  bằng unit test và đối chiếu trực tiếp với code FastAPI hiện có.
- Xoá cứng WC có thể ảnh hưởng dữ liệu thật; UI yêu cầu nhập xác nhận/tên WC và
  backend chỉ cho role có `toilets.delete`.
- Môi trường local cần Docker daemon đang chạy để smoke test đầy đủ; nếu không khả
  dụng sẽ kiểm thử bằng DB test và ghi rõ phần chưa chạy thực tế.
- Không có push notification trong phạm vi này.
