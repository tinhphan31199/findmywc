Có. Với trạng thái hiện tại, **không nên tiếp tục tối ưu kiểu “thêm memo ở mọi nơi”** nữa. Bạn đã xử lý phần lớn bottleneck kiến trúc. Giai đoạn tiếp theo nên chuyển sang **profiling + tối ưu các điểm dễ gây jank thực tế**.

Mình sẽ ưu tiên như sau:

### P0 — Nên làm ngay

**1. Kiểm soát số lần render thực tế**

Dùng React DevTools/Flipper hoặc profiler để kiểm tra:

```text
GPS update
   ↓
Home render ?
Map render ?
Marker render ?
BottomSheet render ?
PlaceRow render ?
```

Mục tiêu:

```text
GPS update
├── UserLocation        ← render
├── Route               ← update
├── Map                  ← KHÔNG full rerender
├── 20 markers           ← KHÔNG rerender
└── BottomSheet          ← KHÔNG rerender
```

Đây có thể đem lại khác biệt lớn hơn việc thêm `useMemo` tiếp.

---

**2. Map marker: giảm marker thật sự được mount**

Bạn đã có clustering, nhưng nên kiểm tra khi zoom gần:

```text
20–50 marker visible
```

thay vì hàng trăm marker.

Nếu dataset lớn:

```text
10,000 WC
   ↓
viewport query
   ↓
cluster
   ↓
20–50 rendered markers
```

Đặc biệt tránh truyền object mới vào marker mỗi render:

```tsx
<ToiletPin
  toilet={{ ...toilet }}
/>
```

nên giữ reference ổn định.

---

**3. Không update state GPS nếu thay đổi không đáng kể**

`watchPositionAsync` 75m là tốt, nhưng còn có thể lọc:

```text
GPS event
   ↓
distance < 10m?
   ├── yes → ignore
   └── no  → update
```

và tách:

```text
location state
latitude/longitude
```

khỏi những state UI khác.

---

### P1 — Rất đáng làm cho app Map

**4. Không để map controlled quá mức**

Đây là một bottleneck hay gặp.

Tránh kiểu:

```tsx
<MapView
  region={region}
/>
```

rồi liên tục:

```tsx
setRegion(...)
```

khi user pan/zoom.

Ưu tiên:

```text
Map native state
      ↓
onCameraChange
      ↓
chỉ lưu state cần thiết
```

Map nên được **native quản lý camera**, React chỉ điều khiển khi thực sự cần.

---

**5. Bottom Sheet không nên làm Map rerender**

Kiến trúc tốt:

```text
              ┌── Map
Home ─────────┤
              ├── BottomSheet
              └── BottomNavigation
```

Không nên:

```text
Home state
    ↓
Home render
    ↓
Map
    ↓
BottomSheet
    ↓
100 PlaceCard
```

Bottom Sheet gesture nên chạy hoàn toàn bằng Reanimated shared values.

---

**6. Search không gọi API mỗi ký tự**

Bạn đã debounce 400ms, nhưng còn nên dùng:

```text
"a"
 ↓
ignore / local
"an"
 ↓
ignore
"anh"
 ↓
400ms
 ↓
API
```

và cancel request cũ:

```text
request A
request B
request C

        ↓

chỉ C được sử dụng
```

TanStack Query có thể tận dụng `AbortSignal`.

---

### P1 — Startup

**7. Tối ưu cold start**

Đây là phần bạn chưa thể kết luận chỉ từ TypeScript/pytest.

Đừng load tất cả ngay:

```text
App startup
├── Map
├── GPS
├── API
├── images
├── auth
├── favorites
├── reviews
├── analytics
└── notifications
```

Thay bằng:

```text
0ms
 ↓
App shell
 ↓
Map
 ↓
cached WC
 ↓
GPS
 ↓
nearby API
 ↓
secondary features
   ├── reviews
   ├── favorites
   └── analytics
```

Những thứ không cần cho first paint nên lazy-load.

---

**8. Lazy load màn hình nặng**

Ví dụ:

```text
Home
Search
Map
```

load trước.

Còn:

```text
ReviewDetail
PhotoGallery
Settings
ReportPlace
Profile
```

load khi navigate.

---

### P2 — Network

**9. Response API phải thật nhỏ**

Không trả:

```json
{
  "id": 1,
  "name": "...",
  "description": "...",
  "reviews": [...],
  "photos": [...],
  "openingHours": [...],
  "owner": {...}
}
```

cho nearby API.

Nearby chỉ cần:

```json
{
  "id": 1,
  "name": "WC Vincom",
  "lat": 10.77,
  "lng": 106.69,
  "distance": 120,
  "rating": 4.2,
  "thumbnailUrl": "..."
}
```

Click vào place mới:

```text
GET /places/{id}
```

Review:

```text
GET /places/{id}/reviews
```

Photos:

```text
GET /places/{id}/photos
```

Đây gọi là **progressive data loading**.

---

**10. Prefetch nơi user sắp đi tới**

Ví dụ user chọn:

```text
WC A
```

thì có thể prefetch:

```text
Place detail
Reviews
Photos
Route
```

trước khi BottomSheet mở hoàn toàn.

UX sẽ có cảm giác nhanh hơn dù backend không nhanh hơn.

---

### P2 — Image

Bạn đã giảm thumbnail cực mạnh. Tiếp theo:

```text
thumbnail
    ↓
memory cache
    ↓
disk cache
    ↓
network
```

Với React Native, ưu tiên thư viện image native có caching tốt thay vì tự quản lý cache bằng JS.

Đồng thời:

```text
Map marker image
```

nên dùng **một asset nhỏ cố định**, không tải ảnh WC thật cho từng marker.

---

### P3 — Database

PostGIS hiện tại đã đúng, nhưng nên kiểm tra query plan:

```sql
EXPLAIN (ANALYZE, BUFFERS)
...
```

Bạn muốn thấy:

```text
Index Scan
Bitmap Index Scan
```

thay vì:

```text
Seq Scan
```

Đồng thời index nên phù hợp với query thực tế.

Ví dụ:

```sql
CREATE INDEX idx_places_location
ON places
USING GIST(location);
```

Sau đó benchmark:

```text
1k records
10k
100k
1M
```

Nếu 1M WC vẫn query nearby ổn thì architecture đang rất tốt.

---

# P4 — Đo 60 FPS thật

Đây mới là bước mình khuyên bạn làm tiếp.

Đừng đo:

```text
npm start
Expo Go
```

Mà:

```text
EAS production
       ↓
iPhone thật
       +
Android thật
```

Test 5 scenario:

```text
1. Pan map nhanh
2. Zoom map liên tục
3. Drag BottomSheet
4. GPS update
5. Scroll 100+ WC
```

Đặc biệt test đồng thời:

```text
GPS
 +
Map movement
 +
BottomSheet
 +
20 markers
```

Nếu vẫn giữ được ~60 FPS thì mới có cơ sở nói app **mượt thực tế**.

---

# Thứ tự mình sẽ làm cho project của bạn

Hiện tại mình **không khuyên sửa architecture nữa**. Làm theo thứ tự:

```text
                    CURRENT
                       │
                       ▼
              ┌─────────────────┐
              │ 1. Render Profiler│
              └────────┬────────┘
                       ▼
              ┌─────────────────┐
              │ 2. Map profiling │
              └────────┬────────┘
                       ▼
              ┌─────────────────┐
              │ 3. Cold startup  │
              └────────┬────────┘
                       ▼
              ┌─────────────────┐
              │ 4. API benchmark │
              └────────┬────────┘
                       ▼
              ┌─────────────────┐
              │ 5. Real-device   │
              │    FPS benchmark │
              └────────┬────────┘
                       ▼
              ┌─────────────────┐
              │ 6. Fix actual    │
              │    bottlenecks   │
              └─────────────────┘
```

**Điểm quan trọng nhất:** hiện tại app của bạn đã ở mức **architecture khá tốt**. Từ đây, tối ưu thêm mà không profiling rất dễ rơi vào tình trạng code phức tạp hơn nhưng người dùng **không cảm nhận nhanh hơn**.

Nếu mục tiêu là WC Finder, mình sẽ đặt benchmark production như:

```text
Cold start       < 1.5s
Cached first UI  < 500ms
Nearby API p95   < 500ms
Map interaction  ~60 FPS
BottomSheet      ~60 FPS
List scroll      ~60 FPS
GPS update       không gây jank
Memory           ổn định khi dùng 15–30 phút
```

Trong đó **p95 latency + dropped frames + memory growth** quan trọng hơn chỉ nhìn một con số average.
