Được. Với app này mình khuyên thiết kế theo hướng **mobile-first + map-first**, vì hành vi chính là: **mở app → lấy vị trí → thấy WC gần nhất → chọn → dẫn đường**.

Dưới đây là spec có thể dùng trực tiếp để đưa cho AI coding agent triển khai.

# SPEC — WC Finder

**Tên tạm:** `WC Finder`
**FE:** React Native + TypeScript
**BE:** Python + FastAPI
**Database:** PostgreSQL + PostGIS
**Map:** MapLibre/Mapbox hoặc Google Maps
**Data:** OpenStreetMap + Community + POI enrichment
**Architecture:** REST API + background workers

---

# 1. Product Goal

Ứng dụng cho phép người dùng:

1. Tìm WC gần vị trí hiện tại.
2. Xem WC trên bản đồ.
3. Xem khoảng cách/thời gian đi bộ.
4. Xem trạng thái mở/đóng.
5. Xem tiện ích của WC.
6. Đánh giá WC.
7. Thêm WC mới.
8. Báo cáo WC sai/đóng.
9. Upload ảnh.
10. Xác minh dữ liệu WC.

Core UX:

```text
Open App
   ↓
Get GPS
   ↓
Show Map
   ↓
Find nearby toilets
   ↓
Select toilet
   ↓
View details
   ↓
Navigate
```

---

# 2. Tech Stack

## Frontend

```text
React Native
TypeScript
Expo / React Native CLI
React Navigation
TanStack Query
Zustand
React Native Maps / MapLibre
React Native Geolocation
React Native Permissions
React Native Image Picker
React Native Reanimated
React Native Bottom Sheet
```

UI:

```text
NativeWind
React Native Paper
```

hoặc nếu muốn UI custom hoàn toàn:

```text
Tamagui
```

---

# 3. Backend

```text
Python 3.12+
FastAPI
Pydantic v2
SQLAlchemy 2
Alembic
PostgreSQL
PostGIS
Redis
Celery / ARQ
```

Optional:

```text
S3 / MinIO
OpenTelemetry
Prometheus
Grafana
```

---

# 4. Backend Architecture

```text
                 ┌───────────────┐
                 │ React Native  │
                 └───────┬───────┘
                         │
                       HTTPS
                         │
                 ┌───────▼───────┐
                 │    FastAPI    │
                 └───────┬───────┘
                         │
        ┌────────────────┼────────────────┐
        ▼                ▼                ▼
   Toilet Service   Review Service   User Service
        │                │                │
        └────────────────┼────────────────┘
                         ▼
                  PostgreSQL/PostGIS
                         │
                 ┌───────▼───────┐
                 │ Redis / Queue  │
                 └───────┬───────┘
                         │
              ┌──────────┼──────────┐
              ▼          ▼          ▼
             OSM      Enrichment   Images
           Importer     Worker      Worker
```

---

# 5. Project Structure — BE

```text
wc-finder-api/
│
├── app/
│   ├── main.py
│   │
│   ├── api/
│   │   ├── routes/
│   │   │   ├── toilets.py
│   │   │   ├── reviews.py
│   │   │   ├── reports.py
│   │   │   ├── users.py
│   │   │   ├── uploads.py
│   │   │   └── health.py
│   │   │
│   │   └── dependencies.py
│   │
│   ├── core/
│   │   ├── config.py
│   │   ├── security.py
│   │   └── database.py
│   │
│   ├── models/
│   │   ├── toilet.py
│   │   ├── review.py
│   │   ├── report.py
│   │   └── user.py
│   │
│   ├── schemas/
│   │   ├── toilet.py
│   │   ├── review.py
│   │   └── report.py
│   │
│   ├── services/
│   │   ├── toilet_service.py
│   │   ├── search_service.py
│   │   ├── review_service.py
│   │   └── ranking_service.py
│   │
│   ├── repositories/
│   │   ├── toilet_repository.py
│   │   └── review_repository.py
│   │
│   └── workers/
│       ├── osm_import.py
│       ├── enrichment.py
│       └── verification.py
│
├── migrations/
├── tests/
├── Dockerfile
├── docker-compose.yml
└── pyproject.toml
```

---

# 6. Database

## `toilets`

```sql
CREATE TABLE toilets (
    id UUID PRIMARY KEY,

    name VARCHAR(255),

    location GEOGRAPHY(POINT, 4326) NOT NULL,

    address TEXT,

    source VARCHAR(50) NOT NULL,
    source_id VARCHAR(255),

    toilet_type VARCHAR(50),

    gender VARCHAR(30),

    is_free BOOLEAN,

    is_open_24h BOOLEAN,

    opening_hours TEXT,

    wheelchair BOOLEAN,
    baby_changing BOOLEAN,
    bidet BOOLEAN,
    shower BOOLEAN,

    cleanliness_score DECIMAL(3,2),

    rating DECIMAL(3,2),
    review_count INTEGER DEFAULT 0,

    verification_status VARCHAR(30),

    status VARCHAR(30),

    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    last_verified_at TIMESTAMP
);
```

Index:

```sql
CREATE INDEX idx_toilets_location
ON toilets
USING GIST(location);
```

---

# 7. Toilet Type

```text
PUBLIC
MALL
RESTAURANT
CAFE
CONVENIENCE_STORE
GAS_STATION
TRANSPORT
PARK
HOSPITAL
OTHER
```

---

# 8. Verification Status

```text
UNVERIFIED
COMMUNITY_VERIFIED
ADMIN_VERIFIED
REPORTED
CLOSED
```

UI:

```text
🟢 Verified
🟡 Community verified
⚪ Unverified
🔴 Reported
```

---

# 9. API

## Nearby Toilet

```http
GET /api/v1/toilets/nearby
```

Parameters:

```text
lat
lng
radius
limit
gender
free_only
wheelchair
open_now
sort
```

Example:

```http
GET /api/v1/toilets/nearby?lat=10.7769&lng=106.7009&radius=2000
```

Response:

```json
{
  "items": [
    {
      "id": "uuid",
      "name": "Public Toilet",
      "latitude": 10.7769,
      "longitude": 106.7009,
      "distance_meters": 120,
      "walking_minutes": 2,
      "is_free": true,
      "open_now": true,
      "rating": 4.3,
      "verification_status": "COMMUNITY_VERIFIED"
    }
  ],
  "total": 12
}
```

---

# 10. Toilet Detail

```http
GET /api/v1/toilets/{id}
```

Response:

```json
{
  "id": "uuid",
  "name": "WC Công viên",
  "address": "...",
  "location": {
    "latitude": 10.77,
    "longitude": 106.70
  },

  "distance_meters": 120,

  "rating": 4.4,
  "review_count": 32,

  "is_free": true,
  "open_now": true,

  "opening_hours": "06:00-22:00",

  "features": {
    "male": true,
    "female": true,
    "unisex": false,
    "wheelchair": true,
    "baby_changing": true,
    "bidet": true,
    "shower": false
  },

  "verification": {
    "status": "COMMUNITY_VERIFIED",
    "last_verified_at": "2026-09-15T08:30:00Z"
  },

  "photos": []
}
```

---

# 11. Add Toilet

```http
POST /api/v1/toilets
```

Request:

```json
{
  "name": "WC công cộng",
  "latitude": 10.7769,
  "longitude": 106.7009,
  "address": "...",
  "type": "PUBLIC",
  "is_free": true,
  "features": {
    "male": true,
    "female": true,
    "wheelchair": true
  }
}
```

BE sẽ:

```text
Receive
 ↓
Validate coordinates
 ↓
Check duplicate
 ↓
Create toilet
 ↓
verification = UNVERIFIED
 ↓
Queue verification
```

---

# 12. Duplicate Detection

Đây là phần **rất quan trọng**.

Khi user thêm WC:

```text
New toilet
     ↓
PostGIS search radius 30m
     ↓
Existing toilet?
   /       \
 YES       NO
 ↓          ↓
Suggest    Create
merge
```

API:

```http
GET /api/v1/toilets/duplicates
```

---

# 13. Review

```http
POST /api/v1/toilets/{id}/reviews
```

```json
{
  "rating": 5,
  "cleanliness": 4,
  "comment": "Sạch và có vòi xịt",
  "visited_at": "2026-09-15T08:20:00Z"
}
```

---

# 14. Report

```http
POST /api/v1/toilets/{id}/reports
```

Types:

```text
CLOSED
WRONG_LOCATION
WRONG_INFORMATION
NO_TOILET
DIRTY
NOT_ACCESSIBLE
DUPLICATE
OTHER
```

Example:

```json
{
  "type": "CLOSED",
  "comment": "WC đã đóng từ lâu"
}
```

---

# 15. FE Architecture

```text
src/
│
├── app/
│
├── screens/
│   ├── HomeScreen
│   ├── ToiletDetailScreen
│   ├── AddToiletScreen
│   ├── ReviewScreen
│   ├── ReportScreen
│   └── ProfileScreen
│
├── components/
│   ├── Map
│   ├── ToiletMarker
│   ├── ToiletCard
│   ├── ToiletBottomSheet
│   ├── FilterSheet
│   ├── Rating
│   └── FeatureBadge
│
├── services/
│   ├── api.ts
│   ├── toiletApi.ts
│   └── location.ts
│
├── stores/
│   ├── mapStore.ts
│   └── userStore.ts
│
├── hooks/
│   ├── useLocation.ts
│   ├── useNearbyToilets.ts
│   └── useToilet.ts
│
├── types/
│
└── utils/
```

---

# 16. Home Screen

Đây là màn hình quan trọng nhất.

```text
┌──────────────────────────────┐
│ 🔍 Tìm WC gần đây       ⚙️  │
├──────────────────────────────┤
│                              │
│                              │
│             🚻               │
│       🚻                     │
│                   🚻         │
│                              │
│            📍               │
│          YOU                 │
│                              │
│                    [◎]       │
│                              │
├──────────────────────────────┤
│ 🔧 Bộ lọc                    │
│                              │
│ 🚻 WC gần nhất               │
│                              │
│ ┌──────────────────────────┐ │
│ │ 🚻 WC Công viên          │ │
│ │ 120m • 2 phút            │ │
│ │ ⭐ 4.5   🆓 Miễn phí     │ │
│ │ 🟢 Đang mở               │ │
│ └──────────────────────────┘ │
└──────────────────────────────┘
```

**Map chiếm ~70–80% màn hình**, bottom sheet hiển thị WC gần nhất.

---

# 17. Marker Design

Không nên dùng marker Google Maps mặc định.

Custom:

```text
      🚻
     ┌───┐
     │120│
     └───┘
```

Hoặc:

```text
    🚻
   120m
```

Màu:

```text
Green  = Open
Gray   = Unknown
Red    = Closed
Yellow = Reported
```

---

# 18. Bottom Sheet

Khi click marker:

```text
┌──────────────────────────────┐
│             ━━━              │
│                              │
│ 🚻 WC Công viên              │
│ ⭐ 4.5 (32)                  │
│                              │
│ 📍 120m                      │
│ 🚶 2 phút                    │
│                              │
│ 🟢 Đang mở                   │
│ 🆓 Miễn phí                  │
│ ♿ Xe lăn                    │
│ 🚿 Vòi xịt                   │
│                              │
│ [ 🧭 CHỈ ĐƯỜNG ]             │
│                              │
│ 👍 Đánh giá   ⚠️ Báo lỗi     │
└──────────────────────────────┘
```

---

# 19. Filter

Bottom sheet:

```text
Khoảng cách

○ 500m
○ 1km
● 2km
○ 5km

Tiện ích

☐ Miễn phí
☐ Xe lăn
☐ Có vòi xịt
☐ Có chỗ thay tã

Giới tính

☐ Nam
☐ Nữ
☐ Unisex

Trạng thái

☑ Đang mở

[ ÁP DỤNG ]
```

---

# 20. Add Toilet Flow

```text
Home
 ↓
+
 ↓
Choose location
 ↓
Add information
 ↓
Upload photo
 ↓
Submit
 ↓
Duplicate detection
 ↓
Confirm
 ↓
Created
```

Screen:

```text
┌──────────────────────────┐
│ ← Thêm WC                │
├──────────────────────────┤
│                          │
│        📍 MAP            │
│                          │
├──────────────────────────┤
│ Tên WC                   │
│ [____________________]   │
│                          │
│ Loại                     │
│ [ WC công cộng      ▼ ]  │
│                          │
│ ☑ Miễn phí               │
│ ☑ Nam                    │
│ ☑ Nữ                     │
│ ☐ Xe lăn                 │
│ ☐ Chỗ thay tã            │
│                          │
│ 📷 Thêm ảnh              │
│                          │
│ [ THÊM WC ]              │
└──────────────────────────┘
```

---

# 21. User Location

FE cần xử lý:

```text
Permission
 ↓
GPS
 ↓
Location
 ↓
GET /toilets/nearby
```

States:

```text
LOCATION_LOADING
LOCATION_GRANTED
LOCATION_DENIED
LOCATION_DISABLED
LOCATION_ERROR
```

Nếu denied:

```text
Không thể xác định vị trí

Bạn có thể tìm WC bằng cách
di chuyển bản đồ.

[ MỞ CÀI ĐẶT ]
```

---

# 22. Map Interaction

Khi user kéo map:

```text
Map moved
 ↓
debounce 300-500ms
 ↓
Get map center
 ↓
API nearby
 ↓
Update markers
```

Không gọi API mỗi pixel di chuyển.

---

# 23. Ranking Algorithm

Không nên chỉ:

```text
ORDER BY distance
```

Nên tính:

```text
score =
    distance_score
  + rating_score
  + verification_score
  + freshness_score
  + open_score
```

Ví dụ:

```text
Distance       40%
Open           20%
Rating         15%
Verification   15%
Freshness      10%
```

Một WC cách 150m nhưng đã bị report đóng phải xếp sau WC cách 250m đang mở.

---

# 24. Data Import

Worker:

```text
OSM
 ↓
Download
 ↓
Parse
 ↓
Normalize
 ↓
Validate
 ↓
Deduplicate
 ↓
PostGIS
```

Command:

```bash
python -m app.workers.osm_import
```

Cron:

```text
Daily
```

Hoặc:

```text
Weekly full import
+ realtime community updates
```

---

# 25. Data Source Model

Không nên hard-code nguồn.

```text
data_sources

id
name
type
external_id
url
last_synced_at
```

Ví dụ:

```text
OSM
COMMUNITY
GOOGLE
ADMIN
```

Mỗi toilet:

```text
source = OSM
source_id = node/123456
```

Điều này giúp bạn sau này dễ thêm nguồn khác.

---

# 26. Authentication

MVP có thể **không bắt đăng nhập khi tìm WC**.

Cho phép:

```text
Guest
 ↓
Search
 ↓
View
 ↓
Navigate
```

Chỉ yêu cầu login khi:

```text
Add WC
Review
Report
Upload photo
```

Có thể hỗ trợ:

```text
Google
Apple
Anonymous → upgrade account
```

---

# 27. Image Storage

Không lưu ảnh trực tiếp PostgreSQL.

```text
React Native
      ↓
Presigned URL
      ↓
S3 / MinIO
      ↓
Image URL
      ↓
PostgreSQL
```

Table:

```text
toilet_photos

id
toilet_id
user_id
url
thumbnail_url
created_at
status
```

---

# 28. Caching

Redis:

```text
nearby:{geohash}:{filters}
```

TTL:

```text
30–120 seconds
```

Không nên cache quá lâu vì WC có thể thay đổi trạng thái.

---

# 29. Security

BE:

```text
Rate limiting
JWT
Input validation
Image validation
File size limit
EXIF stripping
Spam detection
Review moderation
Report abuse detection
```

Đặc biệt API:

```text
POST /toilets
POST /reviews
POST /reports
```

phải có rate limit.

---

# 30. MVP Phase

### Phase 1 — Core

```text
[✓] GPS
[✓] Map
[✓] Nearby WC
[✓] Marker
[✓] Toilet detail
[✓] Distance
[✓] Navigate
[✓] OSM import
```

### Phase 2 — Community

```text
[ ] Add WC
[ ] Review
[ ] Rating
[ ] Report
[ ] Photo
[ ] Verification
```

### Phase 3 — Intelligence

```text
[ ] Smart ranking
[ ] Opening hours
[ ] WC cleanliness score
[ ] Duplicate detection
[ ] Automatic data verification
[ ] AI image verification
```

---

# 31. Điểm khác biệt nên tập trung

Mình **không khuyên xây app chỉ như một bản clone Google Maps**.

USP nên là:

> **“WC gần nhất mà bạn thực sự có thể sử dụng.”**

Ví dụ user đang ở trung tâm TP.HCM:

```text
🚻 120m
WC công cộng
🟢 Đang mở
🆓 Miễn phí
⭐ 4.5
♿ Xe lăn
🕐 Verified 8 phút trước

        [ CHỈ ĐƯỜNG ]
```

Thay vì:

```text
🚻 WC
120m
```

Đây chính là nơi **community verification + freshness + opening status** tạo lợi thế.

---

## 32. API MVP cần implement trước

| API                          | Priority |
| ---------------------------- | -------: |
| `GET /toilets/nearby`        |    🔴 P0 |
| `GET /toilets/{id}`          |    🔴 P0 |
| `POST /toilets`              |    🔴 P0 |
| `POST /toilets/{id}/reviews` |    🟠 P1 |
| `POST /toilets/{id}/reports` |    🟠 P1 |
| `POST /uploads/presign`      |    🟠 P1 |
| `GET /toilets/{id}/photos`   |    🟠 P1 |
| `GET /categories`            |    🟢 P2 |
| `GET /stats`                 |    🟢 P2 |

### Stack chốt

```text
                WC FINDER

React Native
    │
    │ REST
    ▼
FastAPI
    │
    ├── Toilet Service
    ├── Search/Ranking
    ├── Review
    ├── Report
    └── Upload
    │
    ▼
PostgreSQL + PostGIS
    │
    ├── Redis
    ├── S3/MinIO
    └── Worker
          │
          └── OpenStreetMap
```

**MVP nên ưu tiên `PostGIS + OSM + MapLibre/Mapbox + React Native`**, vì đây là combo phù hợp nhất cho bài toán map và giúp bạn kiểm soát dữ liệu WC thay vì phụ thuộc hoàn toàn vào một map provider.
