Env hiện tại trên EAS đã đủ 8 biến cho cả 3 môi trường `preview` / `production` / `development`: `ADMOB_ANDROID_APP_ID`, `EXPO_PUBLIC_ADMOB_BANNER_UNIT`, `EXPO_PUBLIC_ALLOW_CLEARTEXT`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOONG_MAPTILES_KEY`, `EXPO_PUBLIC_URL`.

Lưu ý: `EXPO_PUBLIC_*` được nhúng vào JS bundle lúc build, nên phải **build lại** thì env mới có tác dụng (APK cũ `8e7e0e56` vẫn dùng env cũ). `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` hiện không còn trong env EAS — chỉ ảnh hưởng login Google trên web; Android dùng `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` nên không sao.

### 1. Kiểm tra trước
```bash
cd /Users/phantrongtinh/Documents/DEV/findmywc/wc-finder-app
eas whoami
eas env:list preview --format short
eas env:list production --format short
```

### 2. Build lại APK preview theo env `preview` (profile `preview-apk` đã gắn `environment: preview`)
```bash
eas build --platform android --profile preview-apk --non-interactive --no-wait
```
Lệnh in ra link dạng `https://expo.dev/accounts/tinhpt/projects/wc-finder/builds/<id>`. Muốn xem log trực tiếp thì bỏ `--no-wait`. Muốn bỏ cache cũ thêm `--clear-cache`.

### 3. Theo dõi & lấy link tải APK khi xong
```bash
eas build:list --platform android --limit 1
# khi status là FINISHED:
eas build:list --platform android --limit 1 --json | python3 -c 'import sys,json; t=sys.stdin.read(); b=json.loads(t[t.find("["):])[0]; print(b["id"], b["status"]); print((b.get("artifacts") or {}).get("applicationArchiveUrl"))'
# hoặc xem chi tiết 1 build:
eas build:view <build_id> --json
```

### 4. Build bản production (AAB, tự dùng env `production`, `EXPO_PUBLIC_ALLOW_CLEARTEXT=0` theo `eas.json`)
```bash
eas build --platform android --profile production --non-interactive --no-wait
```

### 5. (Tuỳ chọn) Thêm lại `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` nếu cần login web
```bash
eas env:set --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value "<client-id-web>" \
  --environment preview --environment production --environment development \
  --visibility sensitive --non-interactive
```

**Rollback:** bản build cũ vẫn nằm trên trang Builds (link APK cũ còn dùng được tới hạn lưu trữ); đổi lại giá trị env bằng `eas env:set ... --force` rồi build lại. Huỷ build đang chạy: nút Cancel trên trang build.