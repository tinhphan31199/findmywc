# Flushy App (React Native + Expo + TypeScript)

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

## Bản đồ nền Goong (MapLibre)

App dùng `@maplibre/maplibre-react-native` + Goong vector style
`https://tiles.goong.io/assets/goong_map_web.json?api_key=...`.

1. Tạo **Goong Maptiles Key** trong Goong Maps (không phải REST API key của
   backend) và thêm vào `.env`:
   ```bash
   EXPO_PUBLIC_GOONG_MAPTILES_KEY=<maptiles_key>
   ```
   EAS cloud build: thêm cùng tên vào EAS environment (secret/env).
2. Key được bake lúc build nên sau khi `npm install` / đổi key phải prebuild +
   build lại app native (không chạy trên Expo Go):
   ```bash
   npx expo prebuild -p android   # hoặc -p ios
   ./scripts/build-apk-local.sh   # hoặc npx expo run:android
   ```
3. Thiếu key: app hiện hướng dẫn thay vì bản đồ trắng. Goong không có lớp
   traffic nền như Google; tuyến đường vẫn tô màu theo giao thông (nếu API
   trả dữ liệu) và ETA vẫn hoạt động.

## Ghi chú

- Token ẩn danh lưu AsyncStorage, tự cấp khi thao tác ghi đầu tiên (§26).
- Chưa verify chạy máy thật ở đây (cần simulator + `npm install`); code đã review
  tay khớp API backend (nearby/detail/create/reviews/reports/presign/photos).
