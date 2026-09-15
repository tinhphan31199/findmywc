# WC Finder App (React Native + Expo + TypeScript)

Map-first, đúng spec: mở app → GPS → map → WC gần nhất → chi tiết → chỉ đường.
Backend: `wc-finder-api` (chạy `docker compose up` trong đó trước).

## Chạy

MapLibre cần native code nên không chạy trên Expo Go. Dùng dev build:

```bash
cd wc-finder-app
npm install
# Trỏ về backend (LAN IP khi chạy máy thật, localhost khi simulator)
EXPO_PUBLIC_API_URL=http://localhost:8000/api/v1 npx expo start
# rồi: i (iOS simulator) hoặc a (Android emulator), hoặc expo run:ios/android
```

## Màn hình (khớp spec section 15)

- Home: map 70-80% + bottom sheet WC gần nhất, marker màu theo trạng thái (§17),
  debounce 400ms khi kéo map (§22), banner khi denied GPS (§21)
- Filter: khoảng cách, tiện ích, giới tính, đang mở (§19)
- Detail: features, verification, ảnh, chỉ đường, đánh giá, báo lỗi (§18)
- Add: form + kiểm tra trùng 30m → gợi ý mở xem (§12, §20)
- Review (§13), Report (§14)

## Ghi chú

- Tiles dev dùng `demotiles.maplibre.org` (không cần key). Production thay bằng
  style MapLibre/Mapbox riêng.
- Token ẩn danh lưu AsyncStorage, tự cấp khi thao tác ghi đầu tiên (§26).
- Chưa verify chạy máy thật ở đây (cần simulator + `npm install`); code đã review
  tay khớp API backend (nearby/detail/create/reviews/reports/presign/photos).
