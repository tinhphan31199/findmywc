Muốn app mobile native **nhanh và mượt**, đặc biệt với app kiểu **WC Finder có Map + GPS + search + bottom sheet**, nên tối ưu theo 6 tầng: **render → state → network → map → database → native build**.

### 1. Ưu tiên FPS trước

Mục tiêu:

* **60 FPS** là baseline.
* Animation/gesture không bị giật.
* Không render lại cả màn hình khi chỉ thay đổi 1 component.
* Tránh xử lý nặng trên UI thread.

Với React Native:

```tsx
const MemoizedWCItem = React.memo(WCItem);

const renderItem = useCallback(
  ({ item }) => <MemoizedWCItem item={item} />,
  []
);

<FlatList
  data={toilets}
  renderItem={renderItem}
  keyExtractor={(item) => item.id}
  initialNumToRender={10}
  maxToRenderPerBatch={10}
  windowSize={5}
  removeClippedSubviews
/>
```

Đặc biệt **không làm**:

```tsx
{toilets.map(x => <WCItem item={x} />)}
```

nếu danh sách có hàng trăm/hàng nghìn địa điểm.

---

### 2. Quản lý state thật chặt

Một lỗi phổ biến:

```text
GPS thay đổi
   ↓
setLocation()
   ↓
Home render lại
   ↓
Map render lại
   ↓
BottomSheet render lại
   ↓
List render lại
```

Nên tách:

```text
LocationState
     │
     ├── Map
     │
     └── NearbySearch

UIState
     │
     ├── BottomSheet
     └── BottomNavigation
```

Không để một `setState()` ở Home khiến toàn bộ UI render lại.

Nếu dùng React Native, có thể dùng:

* Zustand cho UI state nhẹ
* TanStack Query cho server state
* `useMemo`
* `useCallback`
* `React.memo`

---

### 3. Map là chỗ cần tối ưu mạnh nhất cho WC Finder

Nếu app của bạn là **WC Finder**, map có thể là bottleneck lớn nhất.

Không nên:

```text
1000 WC
 ↓
1000 React Marker
 ↓
1000 component
```

Nên:

```text
Database
   ↓
Spatial query
   ↓
Chỉ lấy WC trong viewport
   ↓
Clustering
   ↓
Map
```

Ví dụ:

```sql
WHERE latitude BETWEEN ...
AND longitude BETWEEN ...
```

Tốt hơn nữa nếu backend dùng PostGIS:

```sql
ST_DWithin(location, user_location, radius)
```

Ví dụ:

```text
User
 ↓
GPS
 ↓
lat/lng
 ↓
API
 ↓
PostGIS
 ↓
20 WC gần nhất
```

Thay vì tải toàn bộ database về mobile.

---

### 4. GPS không được gọi liên tục

Sai:

```text
GPS update
GPS update
GPS update
GPS update
GPS update
...
```

Đối với app tìm WC, thường chỉ cần:

```text
Location update
     ↓
Nếu di chuyển > 50–100m
     ↓
Search nearby
```

Có thể debounce:

```text
GPS
 ↓
50m threshold
 ↓
Debounce 300–500ms
 ↓
API
```

Điều này vừa **mượt UI**, vừa giảm pin và request.

---

### 5. Network phải có cache

Đừng để:

```text
Mở app
 ↓
API
 ↓
chờ
 ↓
hiển thị
```

Nên:

```text
Mở app
 ↓
Cache
 ↓
Hiển thị ngay
 ↓
API background
 ↓
Update data
```

TanStack Query rất phù hợp:

```tsx
useQuery({
  queryKey: ['nearby-wc', lat, lng],
  queryFn: getNearbyWC,
  staleTime: 30_000,
});
```

UX sẽ giống:

```text
0ms      → hiện dữ liệu cache
100ms    → map hiện
300ms    → API response
500ms    → update WC
```

thay vì màn hình loading trắng.

---

### 6. Animation phải chạy native/UI thread

Với gesture như:

* Bottom Sheet
* kéo map
* zoom
* swipe
* transition

nên ưu tiên **Reanimated / native-driven animation**.

Tránh animation kiểu:

```tsx
setState(...)
setState(...)
setState(...)
```

mỗi frame.

Đối với WC Finder:

```text
Map
 │
 ├── Pan
 ├── Pinch
 └── Zoom

Bottom Sheet
 │
 ├── Drag
 └── Snap
```

nên để animation xử lý ở native/UI side càng nhiều càng tốt.

---

## 7. Image cũng ảnh hưởng rất lớn

Không load ảnh gốc:

```text
4000 × 3000
5 MB
```

cho thumbnail 80×80.

Nên backend/CDN trả:

```text
thumbnail
↓
200 × 200
↓
WebP/AVIF
↓
~20–80 KB
```

Và lazy load:

```tsx
<Image
  source={{ uri: thumbnail }}
  resizeMode="cover"
/>
```

Không preload hàng trăm ảnh.

---

## 8. Database phải query theo spatial index

Với WC Finder, schema nên có:

```text
WC
├── id
├── name
├── latitude
├── longitude
├── location
├── address
├── source
├── rating
├── accessibility
└── ...
```

Nếu PostgreSQL/PostGIS:

```sql
CREATE INDEX idx_wc_location
ON wc
USING GIST(location);
```

Sau đó query:

```text
ST_DWithin(location, userLocation, 2000)
```

Backend có thể trả:

```json
{
  "data": [
    {
      "id": "1",
      "name": "Public WC",
      "distance": 120,
      "latitude": 10.77,
      "longitude": 106.69
    }
  ]
}
```

Mobile **không cần biết toàn bộ WC trên thế giới**.

---

# 9. Native build khác rất nhiều Debug

Đừng đánh giá performance bằng:

```bash
npx expo start
```

hoặc development build rồi kết luận app chậm.

Test:

```text
Release build
      ↓
Hermes
      ↓
Optimized JS
      ↓
Real device
```

Với Expo:

```bash
npx expo run:ios --configuration Release
```

hoặc build production qua EAS.

---

# 10. Nếu app của bạn là WC Finder

Mình sẽ thiết kế architecture theo kiểu này:

```text
                 ┌─────────────────────┐
                 │      Mobile App     │
                 │     React Native    │
                 └──────────┬──────────┘
                            │
             ┌──────────────┼──────────────┐
             ↓              ↓              ↓
          MapView       BottomSheet      Search
             │              │              │
             └──────────────┼──────────────┘
                            ↓
                    TanStack Query
                            ↓
                       API Gateway
                            ↓
                    WC Finder API
                            ↓
                       PostGIS
                            ↓
             ┌──────────────┼──────────────┐
             ↓              ↓              ↓
          WC Data       Store Data       Routes
```

### Performance target

| Thành phần      |       Mục tiêu |
| --------------- | -------------: |
| App startup     |         < 1–2s |
| API nearby      |        < 300ms |
| Map interaction |         60 FPS |
| Bottom sheet    |         60 FPS |
| Search debounce |          300ms |
| Nearby radius   |         1–3 km |
| Initial markers |           < 50 |
| List rendering  |    Virtualized |
| Images          | thumbnail/WebP |
| GPS refresh     |        50–100m |
| API cache       |         30–60s |

---

### Nếu muốn "native thật sự"

Nếu bạn đang làm app bằng **Expo + React Native**, mình không khuyên chuyển ngay sang Swift/Kotlin chỉ vì muốn nhanh.

Một app RN được architecture tốt hoàn toàn có thể rất mượt.

Với **WC Finder**, mình sẽ ưu tiên theo thứ tự:

**1. Map rendering**
**2. Bottom Sheet / gesture**
**3. State management**
**4. API + cache**
**5. PostGIS spatial query**
**6. Image loading**
**7. Release build/Hermes**
**8. Chỉ sau đó mới cân nhắc native module**


