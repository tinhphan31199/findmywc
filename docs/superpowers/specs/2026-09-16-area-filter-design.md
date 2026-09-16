# Design — Area Filter (chọn tỉnh/phường-xã, bay bản đồ)

Ngày: 2026-09-16
Trạng thái: Approved (Cách A — BE lưu tọa độ tỉnh + geocode xã on-demand)
File triển khai:
- BE: `app/models/province.py`, `app/workers/province_sync.py`,
  `app/api/routes/provinces.py`, `app/main.py`,
  `migrations/versions/0009_provinces_wards_coords.py`, `tests/test_area_coords.py`
- FE: `src/services/address.ts`, `src/types.ts`, `src/stores/mapStore.ts`,
  `src/components/FilterSheet.tsx`, `src/screens/HomeScreen.tsx`

## 1. Mục tiêu
Thêm mục "Khu vực" vào FilterSheet: chọn tỉnh/TP → chọn phường/xã → Áp dụng
thì bản đồ bay tới khu vực đó, danh sách WC tự load theo tâm mới (dùng luồng
nearby theo center sẵn có, spec section 22).

## 2. Phạm vi / Phi mục tiêu
- Trong phạm vi: cột lat/lng cho provinces/wards, geocode 34 tỉnh lúc sync,
  `GET /wards/{code}` lazy-geocode xã, UI chọn 2 cấp có search, fly-to + chip
  khu vực, nút xóa khu vực.
- Ngoài phạm vi: FK toilets→wards, reverse-geocode WC, geocode toàn bộ 3321 xã
  lúc sync (~1h, dễ bị Nominatim block), offline map.

## 3. Kiến trúc
```text
FilterSheet [Khu vực]
  ├─ selector Tỉnh/TP → GET /provinces?search= (debounce 300ms)
  ├─ selector Phường/Xã → GET /provinces/{code}/wards?search= (cần tỉnh trước)
  └─ Áp dụng → resolve coords → setArea + setCenter → onClose
        ├─ tỉnh: coords có sẵn từ list (worker đã geocode 34/34)
        └─ xã: coords từ list, thiếu → GET /wards/{code} (BE lazy geocode)

HomeScreen
  ├─ useEffect [area] → animateCamera zoom 14 + setCenter
  └─ useNearbyToilets tự refetch theo center (debounce 400ms, sẵn có)
  └─ chip "📍 {xã/tỉnh}" khi area != null → mở lại FilterSheet

BE
  ├─ 0009: provinces.latitude/longitude, wards.latitude/longitude (nullable)
  ├─ geocode_place(query): Nominatim, sleep 1s, fail-soft → (lat, lon)|(None, None)
  ├─ run_all(geocode=True): sau upsert mỗi tỉnh → geocode tên tỉnh → UPDATE
  │   CLI thêm --skip-geocode
  └─ GET /wards/{code}: 404 nếu thiếu; lat NULL → geocode "xã, tỉnh, Vietnam"
      → lưu DB → trả kèm province{code, name}; geocode lỗi → lat null + 200
```

## 4. Data flow
```text
Chọn xã → Áp dụng
  → ward.latitude? có: dùng luôn
  → thiếu: GET /wards/{code} → BE geocode → lưu DB → trả coords
  → setArea({provinceCode, wardCode, label, lat, lng})
  → setCenter(lat, lng)
  → animateCamera + nearby refetch
```

## 5. Xử lý lỗi
- Xã không geocode được → inline error "Không xác định được vị trí...".
- Ward API lỗi mạng → "Không tải được tọa độ. Thử lại."
- Nominatim tuân thủ 1 req/s; worker fail-soft từng tỉnh.
- Tỉnh chọn lại → reset xã (tránh xã sai tỉnh).

## 6. Testing
- BE `tests/test_area_coords.py` (sqlite StaticPool, httpx mock):
  geocode parse, geocode empty→None, ward lazy-geocode + lưu DB,
  cached skip geocode, 404. Full suite 54 passed.
- FE: `npx tsc --noEmit` sạch. Manual: mở Lọc → chọn TP.HCM → Tân Định →
  Áp dụng → map bay + list reload + chip 📍 hiện.
- Verify thật: 34/34 tỉnh có coords; Tân Định lazy-geocode 10.790563,106.6944598.

## 7. Rủi ro / Lưu ý
- Lần đầu mở xã lạ mất 1-2s (Nominatim); các lần sau đọc DB.
- Search ilike %..% đủ cho dropdown MVP.
- Area lưu trong mapStore (không nhét NearbyFilters vì nearby API không có param này).
