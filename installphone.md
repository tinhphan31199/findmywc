cd /Users/phantrongtinh/Documents/DEV/findmywc/wc-finder-app

# 1) Kiểm tra máy đã kết nối chưa (cần thấy mã máy, vd 5PTOEEVSZXONQK)
~/Library/Android/sdk/platform-tools/adb devices

# 2) Cài đè bản release mới (giữ nguyên dữ liệu/phiên đăng nhập)
~/Library/Android/sdk/platform-tools/adb -s 5PTOEEVSZXONCYQK install -r android/app/build/outputs/apk/release/app-release.apk

# 3) Mở app để kiểm tra
~/Library/Android/sdk/platform-tools/adb -s 5PTOEEVSZXONCYQK shell am start -n com.wcfinder.app/.MainActivity


cd /Users/phantrongtinh/Documents/DEV/findmywc/wc-finder-app
set -a && . ./.env && set +a
./android/gradlew -p android assembleRelease --console=plains

./android/gradlew -p android assembleRelease --console=plain