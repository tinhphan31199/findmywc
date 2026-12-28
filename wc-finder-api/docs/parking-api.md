# API thêm parking

Tài liệu API thêm bãi đỗ xe (parking) vào bảng `parkings` của Flushy API. Endpoint
**không yêu cầu đăng nhập / Authorization**; nếu request có Bearer token hợp lệ thì
`created_by` được ghi theo user id (khi body không gửi `created_by`).

- Base URL: `http://<host>:8000/api/v1` (local mặc định `http://localhost:8000/api/v1`)
- Định dạng: JSON (`Content-Type: application/json`), response JSON
- Mã nguồn: `app/api/routes/parkings.py`, `app/schemas/parking.py`,
  `app/models/parking.py`, `app/repositories/parking_repository.py`,
  migration `migrations/versions/0022_parkings.py`

> **Cảnh báo bảo mật:** API này mở công khai — bất kỳ ai gọi được đều có thể thêm
> parking vào DB. Nếu không muốn mở hoàn toàn, hãy chặn/bảo vệ ở tầng
> gateway/reverse proxy (Cloudflare Access, allowlist IP, basic auth, WAF rule...)
> hoặc thêm API key ở tầng hạ tầng.

## Tổng quan endpoint

| Method | Path | Chức năng | Thành công |
| --- | --- | --- | --- |
| `POST` | `/api/v1/parkings` | Thêm parking vào bảng `parkings` | `201` |

Ghi chú:

- `POST /api/v1/parkings/` (có dấu `/` cuối) là alias của `POST /api/v1/parkings`.
- Endpoint không áp dụng rate limit nội bộ; nếu cần giới hạn tần suất, cấu hình ở
  gateway/reverse proxy.
- API này **chỉ thêm mới** parking; không kiểm tra trùng — mỗi request hợp lệ tạo một
  bản ghi mới với `id` UUID riêng.
- Liên quan: `GET /api/v1/route/parking` đọc trực tiếp các bản ghi `ACTIVE` trong bảng
  `parkings` (lọc theo loại xe + bán kính, trả gần nhất tối đa 5, không dùng
  Overpass/cache Redis). API này ghi dữ liệu parking vào DB để endpoint gợi ý sử dụng.

## Request — `POST /api/v1/parkings`

### Request body

| Trường | Kiểu | Bắt buộc | Giới hạn / mặc định | Ghi chú |
| --- | --- | --- | --- | --- |
| `name` | string | **Có** | 1..255 ký tự | Tên bãi đỗ; trim khoảng trắng, rỗng → `422` |
| `latitude` | float | **Có** | -90..90 | Vĩ độ |
| `longitude` | float | **Có** | -180..180 | Kinh độ |
| `address` | string \| null | Không | ≤ 2000 | Địa chỉ; trim, rỗng → `null` |
| `kind` | string | Không | `motorbike`, `car`, `mixed` | Mặc định `mixed` (xe máy & ô tô) |
| `fee` | bool \| null | Không | `true` / `false` / `null` | Có phí hay không; không gửi → `null` (không rõ) |
| `covered` | bool \| null | Không | `true` / `false` / `null` | Có mái che hay không; không gửi → `null` (không rõ) |
| `capacity` | int \| null | Không | 1..100000 | Sức chứa (số chỗ); không gửi → `null` |
| `source` | string \| null | Không | ≤ 50 | Nguồn dữ liệu; trim, rỗng/không gửi → `"COMMUNITY"` |
| `source_id` | string \| null | Không | ≤ 255 | ID nguồn (vd `node/123`, `way/456`); trim, rỗng → `null` |
| `status` | string | Không | `ACTIVE` (mặc định) hoặc `HIDDEN` | Trạng thái hiển thị |
| `created_by` | string \| null | Không | ≤ 255 | Trim, rỗng → `null`. Thứ tự ưu tiên: `created_by` trong body → user id từ Bearer token hợp lệ (nếu có) → `"api"` |

`extra = forbid`: gửi field lạ trong body sẽ bị `422`.

Quy tắc chuẩn hoá:

- `name`, `address`, `source`, `source_id`, `created_by` được trim khoảng trắng đầu/cuối.
- Chuỗi rỗng sau khi trim ở các field optional được coi như `null`; riêng `source`
  rỗng/không gửi dùng mặc định `"COMMUNITY"`.
- `kind` chỉ chấp nhận đúng 3 giá trị viết thường `motorbike`, `car`, `mixed`.
- `capacity` phải ≥ 1 (không chấp nhận `0` hoặc số âm).

### Ví dụ body tối thiểu

```json
{
  "name": "Bãi đỗ xe Chợ Bến Thành",
  "latitude": 10.7725,
  "longitude": 106.698
}
```

### Ví dụ body đầy đủ

```json
{
  "name": "Bãi đỗ xe Chợ Bến Thành",
  "address": "Lê Lợi, Quận 1, TP. Hồ Chí Minh",
  "latitude": 10.7725,
  "longitude": 106.698,
  "kind": "car",
  "fee": true,
  "covered": false,
  "capacity": 120,
  "source": "OSM",
  "source_id": "way/123456",
  "status": "ACTIVE",
  "created_by": "partner-x"
}
```

## Luồng xử lý khi thêm

1. Validate body bằng Pydantic (`extra = forbid`, giới hạn kiểu/độ dài/toạ độ).
2. Chuẩn hoá chuỗi (trim, rỗng → `null`), áp mặc định:
   - `kind = "mixed"` nếu không gửi
   - `source = "COMMUNITY"` nếu không gửi/rỗng
   - `status = "ACTIVE"` nếu không gửi
   - `created_by = created_by (body) || user_id (Bearer hợp lệ) || "api"`
3. Tạo bản ghi `Parking` với `id` UUID v4, `created_at = updated_at = now` (UTC).
4. Insert vào bảng `parkings`, commit, đọc lại bản ghi.
5. Trả `201` kèm parking vừa tạo.

Lỗi DB không được che giấu — trả `500` cho client.

## Response thành công (`201`)

```json
{
  "ok": true,
  "id": "8f1c2e7a-6b1e-4e0e-9d9c-1a2b3c4d5e6f",
  "name": "Bãi đỗ xe Chợ Bến Thành",
  "address": "Lê Lợi, Quận 1, TP. Hồ Chí Minh",
  "latitude": 10.7725,
  "longitude": 106.698,
  "kind": "car",
  "fee": true,
  "covered": false,
  "capacity": 120,
  "source": "OSM",
  "source_id": "way/123456",
  "status": "ACTIVE",
  "created_by": "partner-x",
  "created_at": "2026-12-28T09:30:00.123456+00:00",
  "updated_at": "2026-12-28T09:30:00.123456+00:00"
}
```

| Trường response | Kiểu | Ghi chú |
| --- | --- | --- |
| `ok` | bool | Luôn `true` |
| `id` | UUID | Khoá chính bản ghi vừa tạo |
| `name` | string | Tên đã trim |
| `address` | string \| null | Địa chỉ hoặc `null` |
| `latitude` | float | Vĩ độ |
| `longitude` | float | Kinh độ |
| `kind` | string | `motorbike`, `car` hoặc `mixed` |
| `fee` | bool \| null | Có phí / miễn phí / không rõ |
| `covered` | bool \| null | Có mái che / không / không rõ |
| `capacity` | int \| null | Số chỗ hoặc `null` |
| `source` | string | Mặc định `"COMMUNITY"` |
| `source_id` | string \| null | ID nguồn hoặc `null` |
| `status` | string | `ACTIVE` hoặc `HIDDEN` |
| `created_by` | string \| null | Người/tác nhân tạo |
| `created_at` | string (ISO 8601) | Thời điểm tạo (UTC) |
| `updated_at` | string (ISO 8601) | Thời điểm cập nhật (UTC); lúc tạo bằng `created_at` |

## Bảng lưu trữ `parkings`

Migration `0022` tạo bảng `parkings` (PostgreSQL):

| Cột | Kiểu DB | Null | Mặc định | Ghi chú |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | — | Primary key |
| `name` | `varchar(255)` | NOT NULL | — | Tên bãi đỗ |
| `address` | `text` | NULL | — | Địa chỉ |
| `latitude` | `double precision` | NOT NULL | — | CHECK `-90..90` |
| `longitude` | `double precision` | NOT NULL | — | CHECK `-180..180` |
| `kind` | `varchar(20)` | NOT NULL | `'mixed'` | CHECK `motorbike` / `car` / `mixed` |
| `fee` | `boolean` | NULL | — | Có phí |
| `covered` | `boolean` | NULL | — | Có mái che |
| `capacity` | `integer` | NULL | — | CHECK `> 0` |
| `source` | `varchar(50)` | NOT NULL | `'COMMUNITY'` | Nguồn dữ liệu |
| `source_id` | `varchar(255)` | NULL | — | ID nguồn |
| `status` | `varchar(30)` | NOT NULL | `'ACTIVE'` | `ACTIVE` / `HIDDEN` |
| `created_by` | `varchar(255)` | NULL | — | Người/tác nhân tạo |
| `created_at` | `timestamptz` | NOT NULL | `now()` | UTC |
| `updated_at` | `timestamptz` | NOT NULL | `now()` | UTC |

Index: `idx_parkings_location (latitude, longitude)`.

## Mã lỗi thường gặp

| HTTP | Khi nào | Body (ví dụ) |
| --- | --- | --- |
| `201` | Tạo parking thành công | Response phía trên |
| `422` | Thiếu/sai kiểu field, vi phạm giới hạn, field lạ, `name` rỗng, toạ độ ngoài phạm vi, `kind`/`status` không hợp lệ, `capacity` ngoài 1..100000 | `{"detail": [...]}` (Pydantic) |
| `500` | Lỗi DB / server khi lưu | `Internal Server Error` |

Lưu ý: vì endpoint công khai, **không** trả `401` khi thiếu token; token sai/hết hạn
được coi như request ẩn danh (`created_by = "api"`, hoặc `created_by` trong body).

## Ví dụ curl

```bash
BASE=http://localhost:8000/api/v1
```

### Thêm parking tối thiểu (không cần token)

```bash
curl -sS -X POST "$BASE/parkings" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Bãi đỗ xe Chợ Bến Thành",
    "latitude": 10.7725,
    "longitude": 106.698
  }'
```

### Thêm parking đầy đủ

```bash
curl -sS -X POST "$BASE/parkings" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Bãi đỗ xe Chợ Bến Thành",
    "address": "Lê Lợi, Quận 1, TP. Hồ Chí Minh",
    "latitude": 10.7725,
    "longitude": 106.698,
    "kind": "car",
    "fee": true,
    "covered": false,
    "capacity": 120,
    "source": "OSM",
    "source_id": "way/123456"
  }'
```

### Gửi kèm Bearer token (tuỳ chọn)

```bash
curl -sS -X POST "$BASE/parkings" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "name": "Bãi đỗ xe Tao Đàn",
    "latitude": 10.7756,
    "longitude": 106.6927,
    "kind": "motorbike",
    "capacity": 200
  }'
```

Nếu token hợp lệ và body không có `created_by` thì `created_by` = user id trong
token. Không có token vẫn tạo bình thường (`created_by = "api"` hoặc `created_by`
trong body).

## Ghi chú kỹ thuật

- Module: `app/models/parking.py` (SQLAlchemy model `Parking`), `app/schemas/parking.py`
  (`ParkingCreateRequest`), `app/api/routes/parkings.py` (router `/parkings`), khai báo
  trong `app/models/__init__.py` và `app/main.py`.
- Migration: `migrations/versions/0022_parkings.py` (`down_revision = "0021"`), tự
  apply khi API khởi động qua `alembic upgrade head`.
- Toạ độ lưu dạng `latitude`/`longitude` kiểu `double precision` (không dùng PostGIS)
  kèm index `(latitude, longitude)` để query gợi ý bãi đỗ gần đây.
- API không đồng bộ OpenSearch, không xoá cache Redis và không cộng điểm gamification.
- Endpoint không gắn rate limit của `slowapi`/`limiter`.
- Tài liệu này chỉ mô tả `POST /api/v1/parkings`; `GET /api/v1/route/parking` chỉ đọc
  bản ghi `ACTIVE` để gợi ý quanh WC, còn đọc/sửa/xoá parking do admin quản lý ở service khác.
