## Cách 1: Cài nhanh qua HTTP trong cùng Wi‑Fi

Dùng khi điện thoại và Mac đang kết nối **cùng một mạng Wi‑Fi tin cậy**.

### Trên Mac

```bash
cd /Users/phantrongtinh/Documents/DEV/findmywc/wc-finder-app
ipconfig getifaddr en0
```

Lấy IP của Mac, ví dụ `192.168.1.50`.

Chạy server phát file APK

```bash
python3 -m http.server 8000 --bind 0.0.0.0 \
  --directory android/app/build/outputs/apk/release
```

### Trên điện thoại

Mở trình duyệt và truy cập

```text
http://<IP-Mac>:8000/app-release.apk
```

Ví dụ

```text
http://192.168.1.50:8000/app-release.apk
```

Sau khi tải xong

1. Mở file APK vừa tải.
2. Chọn **Cài đặt**.
3. Nếu Android hỏi quyền, chọn **Cài ứng dụng không rõ nguồn gốc** cho trình duyệt/ứng dụng Files rồi quay lại cài.

Sau khi cài xong, nhấn `Ctrl + C` trên Mac để tắt server HTTP.

---

## Cách 2: Cài bằng Wireless ADB

Cách này tiện nếu bạn muốn cài lại nhiều lần bằng lệnh.

### Trên điện thoại

1. Vào **Cài đặt → Tùy chọn nhà phát triển**.
2. Bật **Gỡ lỗi không dây / Wireless debugging**.
3. Chọn **Ghép cặp thiết bị qua Wi‑Fi**.
4. Ghi lại
   - IP và cổng pairing, ví dụ `192.168.1.20:37123`
   - Mã pairing 6 số, ví dụ `123456`

### Trên Mac

Ghép cặp

```bash
adb pair 192.168.1.20:37123
```

Nhập mã pairing hiển thị trên điện thoại.

Kết nối ADB

```bash
adb connect 192.168.1.20:40159
```

Cổng `40159` lấy ở mục **Gỡ lỗi không dây**, không phải cổng pairing.

Kiểm tra

```bash
adb devices
```

Cài app

```bash
cd /Users/phantrongtinh/Documents/DEV/findmywc/wc-finder-app
adb -s 192.168.40.12:46789 install -r android/app/build/outputs/apk/release/app-release.apk
```

Mở app

```bash
adb -s 192.168.1.20:40159 shell monkey -p com.wcfinder.app -c android.intent.category.LAUNCHER 1
```

---

## Lỗi thường gặp

### `adb: command not found`

Thêm Android platform-tools vào PATH

```bash
export PATH="$HOME/Library/Android/sdk/platform-tools:$PATH"
```

### Không tải được từ `http://<IP-Mac>:8000`

Kiểm tra

- Điện thoại và Mac dùng cùng Wi‑Fi.
- Không dùng mạng khách bị chặn thiết bị nội bộ.
- Tắt firewall tạm thời hoặc cho phép Python kết nối mạng cục bộ.
- IP Mac có thể đã đổi, chạy lại `ipconfig getifaddr en0`.

### `INSTALL_FAILED_UPDATE_INCOMPATIBLE`

Nghĩa là máy đang cài bản app ký khác với bản APK mới.

Nếu bạn muốn giữ dữ liệu, không uninstall. Nếu chấp nhận mất dữ liệu app và đang đăng nhập, có thể uninstall rồi cài lại

```bash
adb -s <IP:PORT> uninstall com.wcfinder.app
adb -s <IP:PORT> install android/app/build/outputs/apk/release/app-release.apk
```

### Muốn build bản mới trước khi cài

```bash
cd /Users/phantrongtinh/Documents/DEV/findmywc/wc-finder-app
set -a && . ./.env && set +a
./android/gradlew -p android assembleRelease --console=plain
```

APK nằm tại

```text
/Users/phantrongtinh/Documents/DEV/findmywc/wc-finder-app/android/app/build/outputs/apk/release/app-release.apk
```

 ~/Library/Android/sdk/platform-tools/adb -s 'adb-5PTOEEVSZXONCYQK-6XDfKP (2)._adb-tls-connect._tcp' install -r android/app/build/outputs/apk/release/app-release.apk