# API thêm / cập nhật / xoá toilet (không cần đăng nhập)

Tài liệu 3 API quản lý toilet trong Flushy API, gồm **thêm**, **cập nhật** (kèm ảnh
địa điểm, đánh giá/thảo luận và ảnh thảo luận) và **xoá**. Cả 3 endpoint **không yêu
cầu đăng nhập / Authorization**.

- Base URL: `http://<host>:8000/api/v1` (local mặc định `http://localhost:8000/api/v1`)
- Định dạng: JSON (`Content-Type: application/json`), response JSON
- Mã nguồn: `app/api/routes/toilets.py`, `app/services/toilet_sync.py`,
  `app/schemas/toilet.py`

> **Cảnh báo bảo mật:** 3 API này mở công khai — bất kỳ ai gọi được đều có thể thêm,
> sửa, xoá toilet và dữ liệu con (ảnh, đánh giá, báo cáo). Nếu không muốn mở hoàn
> toàn, hãy chặn/bảo vệ ở tầng gateway/reverse proxy (Cloudflare Access, allowlist IP,
> basic auth, WAF rule...) hoặc thêm API key ở tầng hạ tầng. Rate limit bên dưới chỉ
> giảm spam cơ bản, không phải phân quyền.

## Tổng quan 3 endpoint

| # | Method | Path | Chức năng | Thành công | Rate limit |
| --- | --- | --- | --- | --- | --- |
| 1 | `POST` | `/api/v1/toilets` | Thêm toilet (kèm ảnh, review, ảnh thảo luận ban đầu) | `201` | `10/phút` theo IP + `3/phút` theo user-or-IP |
| 2 | `PUT` / `PATCH` | `/api/v1/toilets/{toilet_id}` | Cập nhật toilet + đồng bộ ảnh/review/ảnh thảo luận | `200` | `30/phút` theo IP |
| 3 | `DELETE` | `/api/v1/toilets/{toilet_id}` | Xoá toilet và toàn bộ dữ liệu con | `200` | `30/phút` theo IP |

Ghi chú:

- `POST /api/v1/toilets/` (có dấu `/` cuối) là alias của `POST /api/v1/toilets`.
- `PUT` và `PATCH` hành xử **giống nhau**: cập nhật từng phần (field không gửi giữ
  nguyên). Không cần gửi lại toàn bộ toilet.
- Rate limit user-or-IP: nếu request có Bearer token hợp lệ thì đếm theo user id,
  ngược lại theo IP client. Vượt hạn mức trả `429 Too Many Requests`.

## 1. Thêm toilet — `POST /api/v1/toilets`

### Request body

#### Field toilet

| Trường | Kiểu | Bắt buộc | Giới hạn / mặc định | Ghi chú |
| --- | --- | --- | --- | --- |
| `latitude` | float | **Có** | -90..90 | Vĩ độ (lưu PostGIS `POINT(lng lat)`) |
| `longitude` | float | **Có** | -180..180 | Kinh độ |
| `name` | string \| null | Không | ≤ 255 | Trim khoảng trắng; rỗng → `null` |
| `address` | string \| null | Không | ≤ 2000 | |
| `ward` | string \| null | Không | ≤ 255 | Phường/xã; trim, rỗng → `null`. Dùng cho tìm kiếm theo khu vực |
| `landmarks` | string \| null | Không | ≤ 2000 | Địa danh nổi tiếng xung quanh (vd `"Công viên Tao Đàn, Dinh Độc Lập"`); trim, rỗng → `null` |
| `content` | string \| null | Không | ≤ 5000 | Mô tả thêm |
| `type` | enum \| null | Không | | `PUBLIC`, `MALL`, `RESTAURANT`, `CAFE`, `CONVENIENCE_STORE`, `GAS_STATION`, `TRANSPORT`, `PARK`, `HOSPITAL`, `OTHER` → lưu cột `toilet_type` |
| `gender` | enum/string \| null | Không | ≤ 30 khi lưu | `MALE`, `FEMALE`, `UNISEX` (chấp nhận cả chuỗi khác) |
| `is_free` | bool \| null | Không | | |
| `has_parking` | bool \| null | Không | | Có thể gửi xe: `true` = có chỗ gửi/đỗ xe, `false` = không thể gửi xe, `null`/không gửi = chưa rõ. Cập nhật: không gửi → giữ nguyên; gửi `null` → xoá về chưa rõ |
| `features` | object \| null | Không | | `{male?, female?, wheelchair?, baby_changing?, bidet?, shower?}`. **Chỉ lưu** `wheelchair`, `baby_changing`, `bidet`, `shower`; `male`/`female` nhận nhưng bỏ qua. Cờ không gửi → `null` |
| `opening_hours` | string \| null | Không | ≤ 100 | Vd `"06:00-22:00"`, `"24/7"` |
| `opening_time` | string \| null | Không | `HH:MM` | Nếu không gửi sẽ tự suy ra từ `opening_hours` |
| `closing_time` | string \| null | Không | `HH:MM` | Nếu không gửi sẽ tự suy ra từ `opening_hours` |
| `is_open_24h` | bool \| null | Không | | |
| `source` | string \| null | Không | ≤ 50 | Trim; rỗng/không gửi → `"COMMUNITY"` |
| `source_id` | string \| null | Không | ≤ 255 | Trim; rỗng → `null` |
| `status` | enum \| null | Không | `ACTIVE` (mặc định) hoặc `HIDDEN` | |
| `verification_status` | enum \| null | Không | `UNVERIFIED` (mặc định), `COMMUNITY_VERIFIED`, `ADMIN_VERIFIED`, `REPORTED`, `CLOSED` | Gửi tường minh thì thắng cả auto-promote |
| `rating` | float \| null | Không | 0..5 | Ghi đè điểm tổng hợp (vd từ Google Maps). Không gửi → tính từ `reviews` |
| `cleanliness_score` | float \| null | Không | 0..5 | Như trên |
| `review_count` | int \| null | Không | ≥ 0 | Như trên |
| `created_by` | string \| null | Không | ≤ 255 | Thứ tự ưu tiên: `created_by` trong body → user id từ Bearer token hợp lệ (nếu có) → `"api"` |
| `photos` | array \| null | Không | | Danh sách **ảnh địa điểm** ban đầu (xem mục *Ảnh địa điểm*) |
| `reviews` | array \| null | Không | | Danh sách **đánh giá/thảo luận** ban đầu (xem mục *Đánh giá / thảo luận*) |

`extra = forbid`: gửi field lạ trong body/object con sẽ bị `422`.

#### Item ảnh (`photos`, và `reviews[].photos`)

| Trường | Kiểu | Bắt buộc | Mặc định | Ghi chú |
| --- | --- | --- | --- | --- |
| `id` | UUID \| null | Không | | Chỉ dùng khi cập nhật để khớp ảnh cũ |
| `url` | string | **Có** | | Không rỗng, ≤ 2000 |
| `thumbnail_url` | string \| null | Không | `null` | ≤ 2000 |
| `user_id` | string \| null | Không | `"api"` khi tạo mới | ≤ 255 |
| `status` | enum | Không | `ACTIVE` | `ACTIVE`, `HIDDEN`, `DELETED` |
| `created_at` | datetime \| null | Không | now | ISO 8601 |

#### Item review (`reviews[]`)

| Trường | Kiểu | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| `id` | UUID \| null | Không | Dùng khi cập nhật để khớp review cũ |
| `user_id` | string \| null | Không* | ≤ 255 |
| `user_name` | string \| null | Không* | ≤ 248. Không có `user_id` → lưu `user_id = "google:<tên>"` (cùng quy ước dữ liệu import Google Maps; khi đọc review app hiển thị lại phần tên) |
| `rating` | int | **Có** | 1..5 |
| `cleanliness` | int \| null | Không | 1..5 |
| `comment` | string \| null | Không | ≤ 2000 (nội dung thảo luận) |
| `visited_at` | datetime \| null | Không | ISO 8601, **không được ở tương lai** (→ `422`) |
| `created_at` | datetime \| null | Không | Mặc định now khi tạo mới |
| `photos` | array \| null | Không | **Ảnh thảo luận** gắn với review: `null`/không gửi = giữ nguyên ảnh hiện có (khi tạo mới = không có ảnh); `[]` = xoá hết; `[...]` = đồng bộ theo danh sách |

\* Review mới (không khớp review cũ) bắt buộc phải có `id` hoặc `user_id`/`user_name`,
thiếu → `422`. Mỗi `user_id` chỉ có tối đa 1 review / toilet.

### Luồng xử lý khi thêm

1. Kiểm tra trùng: nếu đã có toilet trong bán kính 30 m (tối đa 5 gợi ý) → trả
   `409` với `{"detail": "possible duplicate", "suggestions": [...]}` (không tạo gì).
2. Tạo bản ghi toilet (`status`, `verification_status`, `source` theo mặc định/body).
3. Tạo ảnh địa điểm (`review_id = NULL`) nếu có `photos`.
4. Tạo review + ảnh thảo luận (`toilet_photo.review_id = review.id`) nếu có `reviews`,
   sau đó tính lại `rating`, `cleanliness_score`, `review_count` từ reviews và tự
   nâng `UNVERIFIED` → `COMMUNITY_VERIFIED` khi có ≥ 3 user khác nhau và điểm ≥ 3.0.
5. Áp giá trị ghi đè tường minh (`rating`, `cleanliness_score`, `review_count`,
   `verification_status`) nếu body có gửi.
6. Xoá cache nearby (`nearby:ver`) và index tài liệu JSON vào OpenSearch chạy nền
   (fail-soft: OpenSearch chưa cấu hình/lỗi thì bỏ qua, API vẫn thành công).
7. Trả `201` kèm trạng thái toilet sau khi tạo (xem *Response chung*).

## 2. Cập nhật toilet — `PUT` / `PATCH /api/v1/toilets/{toilet_id}`

Cập nhật từng phần. Tất cả field đều optional; **field không có trong body sẽ giữ
nguyên** (kể cả gửi `null` cho field nullable = xoá về `null`).

### Quy tắc riêng khi cập nhật

| Trường | Quy tắc |
| --- | --- |
| `latitude`, `longitude` | Phải gửi **đủ cả cặp** (khác `null`); gửi thiếu một trong hai hoặc một cái `null` → `422` `"cần gửi cả latitude và longitude khi đổi vị trí"` |
| `status`, `verification_status`, `source` | Không được `null` → `422` `"{field} không được null"` |
| `name` | Trim; rỗng/`null` → `null` |
| `ward`, `landmarks` | Không gửi → giữ nguyên; gửi chuỗi → trim (tối đa 255/2000 ký tự); gửi `null` hoặc chuỗi rỗng → xoá về `null` |
| `features` | Không gửi → giữ nguyên các cờ. Gửi `null` → xoá cả 4 cờ về `null`. Gửi object → chỉ cập nhật cờ **có mặt** trong object (gửi `null` cho một cờ để xoá cờ đó); cờ vắng mặt giữ nguyên |
| `opening_hours` | Gửi giá trị mới → tự suy lại `opening_time`/`closing_time` (trừ khi gửi tường minh trong cùng request). `opening_hours` rỗng/không parse được → thời gian về `null` |
| `opening_time`, `closing_time` | Gửi tường minh → thắng giá trị suy ra; gửi riêng `opening_time` không đổi `closing_time` |
| `photos` | Không gửi/`null` → giữ nguyên. `[]` → ẩn (DELETED) toàn bộ ảnh địa điểm. `[...]` → danh sách **cuối cùng** của ảnh địa điểm |
| `reviews` | Không gửi/`null` → giữ nguyên. `[]` → xoá toàn bộ review (và ẩn ảnh thảo luận). `[...]` → danh sách **cuối cùng** của review |
| `reviews[].photos` | `null`/không gửi → giữ nguyên ảnh thảo luận hiện có. `[]` → xoá hết ảnh thảo luận của review. `[...]` → danh sách cuối cùng |
| `rating` / `cleanliness_score` / `review_count` | Gửi tường minh → ghi đè sau khi tính lại từ reviews |
| `verification_status` | Gửi tường minh → thắng auto-promote `COMMUNITY_VERIFIED` |
| `updated_at` | Luôn cập nhật thời điểm request (UTC) |

### Ngữ nghĩa đồng bộ danh sách `photos`

Danh sách gửi lên là **danh sách cuối cùng** của phạm vi ảnh (ảnh địa điểm khi
`review_id = NULL`, hoặc ảnh thảo luận trong `reviews[].photos`):

1. **Khớp theo `id`**: ảnh phải thuộc đúng toilet + đúng phạm vi (ảnh địa điểm cho
   `photos`, ảnh của chính review đó cho `reviews[].photos`) và không bị trùng trong
   danh sách; sai → `422`.
2. **Không có `id`**: khớp ảnh cũ cùng `url` còn chưa được khớp trong phạm vi → giữ
   nguyên `id` ảnh đó; không tìm thấy → tạo ảnh mới.
3. Ảnh khớp: `url` được cập nhật; `thumbnail_url`, `user_id` (nếu khác rỗng),
   `created_at` (nếu khác `null`) chỉ đổi khi có gửi trong item; `status` luôn lấy
   theo item (mặc định `ACTIVE`). Nhờ vậy gửi lại ảnh đang `HIDDEN`/`DELETED` sẽ
   khôi phục về `ACTIVE` và giữ nguyên `id`.
4. Ảnh cũ còn trong DB nhưng **không còn trong danh sách** → chuyển `status =
   "DELETED"` (soft delete, ẩn khỏi app và response; dòng vẫn còn và có thể khôi
   phục bằng cách gửi lại `id` hoặc `url`).

### Ngữ nghĩa đồng bộ danh sách `reviews`

1. **Khớp theo `id`**: review phải thuộc toilet, không trùng trong danh sách; sai →
   `422`.
2. **Không có `id`**: khớp theo `user_id` (với `user_name` → `"google:<tên>"`). Nếu
   `user_id` đó đã được một review khác trong cùng danh sách nhận → `422` trùng.
3. Không khớp được cả hai → tạo review mới (thiếu cả `id` lẫn `user_id`/`user_name`
   → `422`).
4. `visited_at` ở tương lai → `422`.
5. Review khớp: cập nhật `rating`, `cleanliness`, `comment`; `visited_at` chỉ đổi khi
   có gửi; `created_at` chỉ đổi khi gửi khác `null`. Đổi `user_id` sang user đã thuộc
   review khác của toilet → `422` (`"đã thuộc review khác"`).
6. `photos` của từng review: xử lý như mục *Ngữ nghĩa đồng bộ danh sách `photos`*
   (mặc định `user_id` của ảnh thảo luận mới = `user_id` của review).
7. Review cũ **không còn trong danh sách** → ảnh thảo luận của nó bị chuyển
   `DELETED`, rồi review bị **xoá hẳn** khỏi DB.
8. Sau khi đồng bộ reviews: tính lại `rating`, `cleanliness_score`, `review_count`
   từ reviews (avg/đếm thực tế); tự nâng `UNVERIFIED` → `COMMUNITY_VERIFIED` khi
   ≥ 3 user khác nhau và điểm ≥ 3.0. Nếu không còn review nào → `rating` và
   `cleanliness_score` = `null`, `review_count` = 0.
9. Sau đó áp giá trị ghi đè tường minh (`rating`, `cleanliness_score`,
   `review_count`, `verification_status`) nếu body có gửi.

Lỗi trong quá trình đồng bộ (422/409) → **rollback toàn bộ** thay đổi của request
(toilet, ảnh, review giữ nguyên như trước).

### Luồng xử lý khi cập nhật

1. Tìm toilet theo `toilet_id`; không tồn tại hoặc không phải UUID → `404`.
2. Áp các field có gửi, đồng bộ `photos`/`reviews` (nếu có), tính lại điểm, áp ghi đè
   tường minh, cập nhật `updated_at`.
3. Xoá cache nearby và index lại toilet vào OpenSearch chạy nền (đọc lại từ DB;
   fail-soft, bỏ qua nếu OpenSearch chưa cấu hình/lỗi).
4. Trả `200` kèm trạng thái toilet sau cập nhật (xem *Response chung*).

## 3. Xoá toilet — `DELETE /api/v1/toilets/{toilet_id}`

Xoá cứng toilet cùng toàn bộ dữ liệu con gắn với nó: ảnh địa điểm + ảnh thảo luận
(`toilet_photos`), đánh giá (`reviews`), báo cáo (`reports`).

- `toilet_id` không tồn tại hoặc không phải UUID → `404` (`{"detail": "not found"}`).
- Xoá thành công → `200`:

```json
{
  "ok": true,
  "id": "8f1c2e7a-6b1e-4e0e-9d9c-1a2b3c4d5e6f",
  "deleted": {
    "photos": 3,
    "reviews": 2,
    "reports": 1
  }
}
```

- `deleted.*` là số dòng đã xoá tương ứng (ảnh gồm cả ảnh địa điểm và ảnh thảo luận,
  kể cả ảnh đang `HIDDEN`/`DELETED`).
- Xoá cache nearby và xoá tài liệu khỏi OpenSearch chạy nền (fail-soft).
- Gọi lại lần 2 cùng id → `404`.

## Response chung của thêm (`201`) và cập nhật (`200`)

```json
{
  "ok": true,
  "id": "8f1c2e7a-6b1e-4e0e-9d9c-1a2b3c4d5e6f",
  "name": "WC Sạch",
  "address": "12 Lê Lợi, Quận 1",
  "ward": "Phường Bến Nghé",
  "landmarks": "Công viên Tao Đàn, Dinh Độc Lập",
  "content": "Sạch sẽ, có giấy",
  "status": "ACTIVE",
  "verification_status": "COMMUNITY_VERIFIED",
  "source": "GOOGLE_MAPS",
  "source_id": "place-123",
  "rating": 4.5,
  "review_count": 2,
  "cleanliness_score": 4.0,
  "photos": [
    {
      "id": "0c7d6a2e-....",
      "url": "https://cdn.example/1.jpg",
      "thumbnail_url": "https://cdn.example/t1.jpg",
      "user_id": "u1",
      "status": "ACTIVE",
      "created_at": "2026-12-24T10:20:30.123456+00:00"
    }
  ],
  "reviews": [
    {
      "id": "b2a4d6f8-....",
      "user_id": "u1",
      "rating": 5,
      "cleanliness": 4,
      "comment": "Rất sạch",
      "visited_at": "2025-12-01T10:00:00+00:00",
      "created_at": "2026-12-24T10:20:30.123456+00:00",
      "photos": [
        {
          "id": "e1f2a3b4-....",
          "url": "https://cdn.example/rv1.jpg",
          "thumbnail_url": null,
          "user_id": "u1",
          "status": "ACTIVE",
          "created_at": "2026-12-24T10:20:30.123456+00:00"
        }
      ]
    }
  ]
}
```

- `photos`: chỉ gồm ảnh địa điểm (`review_id = NULL`) có `status != "DELETED"` (ảnh
  `HIDDEN` vẫn trả kèm `status`), sắp xếp `created_at` giảm dần.
- `reviews`: mọi review hiện có của toilet, sắp xếp `created_at` giảm dần; `photos`
  trong từng review là ảnh thảo luận có `status != "DELETED"`.
- `rating`/`cleanliness_score` trả `null` nếu chưa có; `review_count` trả `0`.

## Mã lỗi thường gặp

| HTTP | Khi nào | Body (ví dụ) |
| --- | --- | --- |
| `201` | Tạo toilet thành công | Response chung |
| `200` | Cập nhật / xoá thành công | Response chung / response xoá |
| `404` | `toilet_id` sai định dạng UUID hoặc không tồn tại | `{"detail": "not found"}` |
| `409` | Tạo toilet trùng (có toilet trong 30 m) | `{"detail": "possible duplicate", "suggestions": [...]}` |
| `409` | Trùng review do unique `(toilet_id, user_id)` (race) | `{"detail": "trùng đánh giá: user_id đã đánh giá toilet này"}` |
| `422` | Body sai kiểu/thiếu field/field lạ; thiếu cặp lat-lng; null field cấm null | `{"detail": [...]}` (Pydantic) hoặc chuỗi lỗi tiếng Việt |
| `429` | Vượt rate limit | `{"detail": "rate limit exceeded"}` |

Lỗi `422` từ phần đồng bộ danh sách (dạng chuỗi trong `detail`):

- `photos[{i}]: ảnh {id} không thuộc toilet này hoặc bị trùng`
- `photos[{i}]: ảnh thảo luận {id} không thuộc toilet này hoặc bị trùng`
- `reviews[{i}]: review {id} không thuộc toilet này`
- `reviews[{i}]: trùng id review {id}`
- `reviews[{i}]: trùng user_id '{uid}' trong danh sách reviews`
- `reviews[{i}]: cần id hoặc user_id/user_name cho đánh giá mới`
- `reviews[{i}]: visited_at không được ở tương lai`
- `reviews[{i}]: user_id '{uid}' đã thuộc review khác của toilet`

Lưu ý: `PUT/PATCH` và `DELETE` vẫn thao tác được trên toilet `status = "HIDDEN"`
(chỉ endpoint `GET /toilets/{id}` mới ẩn toilet `HIDDEN`).

## Ví dụ curl

```bash
BASE=http://localhost:8000/api/v1
```

### Thêm toilet kèm ảnh, review, ảnh thảo luận (không cần token)

```bash
curl -sS -X POST "$BASE/toilets" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "WC Sạch",
    "latitude": 10.7769,
    "longitude": 106.7009,
    "address": "12 Lê Lợi, Quận 1",
    "ward": "Phường Bến Nghé",
    "landmarks": "Công viên Tao Đàn, Dinh Độc Lập",
    "content": "Sạch sẽ, có giấy",
    "type": "MALL",
    "gender": "UNISEX",
    "is_free": true,
    "has_parking": true,
    "features": {"wheelchair": true, "baby_changing": true, "bidet": false, "shower": false},
    "opening_hours": "06:00-22:00",
    "is_open_24h": false,
    "source": "GOOGLE_MAPS",
    "source_id": "place-123",
    "photos": [
      {"url": "https://cdn.example/1.jpg", "thumbnail_url": "https://cdn.example/t1.jpg", "user_id": "u1"},
      {"url": "https://cdn.example/2.jpg"}
    ],
    "reviews": [
      {
        "user_id": "u1", "rating": 5, "cleanliness": 4, "comment": "Rất sạch",
        "visited_at": "2025-12-01T10:00:00Z",
        "photos": [{"url": "https://cdn.example/rv1.jpg"}]
      },
      {"user_name": "Nguyễn Văn A", "rating": 4, "cleanliness": 4, "comment": "Ổn"}
    ]
  }'
```

Gửi kèm `-H "Authorization: Bearer <access_token>"` là tuỳ chọn — nếu token hợp lệ
và body không có `created_by` thì `created_by` được ghi bằng user id trong token;
không có token vẫn tạo bình thường (`created_by = "api"` hoặc `created_by` trong body).

### Cập nhật toilet + đồng bộ ảnh & đánh giá

```bash
TID=8f1c2e7a-6b1e-4e0e-9d9c-1a2b3c4d5e6f

curl -sS -X PATCH "$BASE/toilets/$TID" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "WC Mới",
    "ward": "Phường Bến Nghé",
    "landmarks": "Công viên Tao Đàn, Dinh Độc Lập",
    "features": {"wheelchair": false, "shower": true},
    "opening_hours": "08:30-21:00",
    "photos": [
      {"id": "<id ảnh 1 cũ>", "url": "https://cdn.example/1-new.jpg", "thumbnail_url": "https://cdn.example/t1b.jpg"},
      {"url": "https://cdn.example/3.jpg", "user_id": "u9"}
    ],
    "reviews": [
      {"id": "<id review u1>", "rating": 4, "cleanliness": 5, "comment": "Đã sửa",
       "photos": [{"url": "https://cdn.example/rv1b.jpg"}]},
      {"user_id": "u3", "rating": 5, "comment": "Tuyệt",
       "photos": [{"url": "https://cdn.example/rp3.jpg"}]}
    ]
  }'
```

- Ảnh địa điểm cũ không có trong `photos` → bị ẩn (`DELETED`).
- Review `u1` và review `google:Nguyễn Văn A` không có trong `reviews` → review
  `google:Nguyễn Văn A` bị xoá cùng ảnh thảo luận (nếu có).
- `rating`, `cleanliness_score`, `review_count` được tính lại từ các review còn lại.

Các thao tác cập nhật khác:

```bash
# Chỉ đổi tên (mọi thứ khác giữ nguyên)
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"name": "Tên mới"}'

# Cập nhật phường/xã và địa danh nổi tiếng
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"ward": "Phường Bến Nghé", "landmarks": "Công viên Tao Đàn, Dinh Độc Lập"}'

# Xoá phường/xã và địa danh (về null)
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"ward": null, "landmarks": ""}'

# Đặt / xoá cờ có thể gửi xe
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"has_parking": true}'
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"has_parking": null}'

# Xoá hết ảnh địa điểm (soft delete)
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"photos": []}'

# Giữ nguyên ảnh của review (không gửi "photos"), chỉ sửa nội dung
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"reviews": [{"id": "<id review>", "rating": 5, "comment": "Đã cập nhật"}]}'

# Xoá hết ảnh thảo luận của review
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"reviews": [{"id": "<id review>", "rating": 5, "photos": []}]}'

# Xoá mọi review của toilet
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"reviews": []}'

# Đổi vị trí (phải gửi đủ cặp latitude + longitude)
curl -sS -X PATCH "$BASE/toilets/$TID" -H "Content-Type: application/json" \
  -d '{"latitude": 10.5, "longitude": 106.8}'
```

`PUT` dùng thay cho `PATCH` với cùng body, kết quả tương đương.

### Xoá toilet

```bash
curl -sS -X DELETE "$BASE/toilets/$TID"
# {"ok":true,"id":"...","deleted":{"photos":3,"reviews":2,"reports":1}}
```

## Ghi chú kỹ thuật

- **Ảnh thảo luận** khác **ảnh địa điểm** ở cột `toilet_photos.review_id`: `NULL` =
  ảnh địa điểm; trỏ tới `reviews.id` = ảnh của review đó. API này quản lý cả hai.
- **Không có bảng comment riêng**: "thảo luận" nằm trong `reviews.comment`; "ảnh thảo
  luận" là `toilet_photos` có `review_id`.
- **Soft delete ảnh**: ảnh bị bỏ khỏi danh sách chỉ chuyển `status = "DELETED"` (ẩn
  khỏi app/response), không xoá dòng — gửi lại cùng `id`/`url` sẽ khôi phục. Xoá
  toilet là xoá cứng toàn bộ ảnh/review/report của toilet đó.
- **Xoá review** là xoá cứng (không có trạng thái ẩn cho review); ảnh thảo luận của
  review bị xoá được chuyển `DELETED` (soft) trước khi xoá review.
- **OpenSearch**: thêm → index nền; cập nhật → đọc lại từ DB và reindex nền; xoá →
  delete doc nền. Tất cả fail-soft: khi `ELASTICSEARCH_URL` chưa cấu hình hoặc
  OpenSearch lỗi, API vẫn trả thành công và bỏ qua bước đồng bộ. Khi lỗi kết nối
  (DNS/timeout) hệ thống vào cooldown 60 giây, bỏ qua các thao tác index/delete/
  search tiếp theo và chỉ log 1 dòng cảnh báo; tìm kiếm fallback PostGIS/ILIKE.
- **Cache nearby**: mỗi thao tác thêm/cập nhật/xoá đều bump `nearby:ver` để cache
  gần đó tự hết hiệu lực (fail-open).
