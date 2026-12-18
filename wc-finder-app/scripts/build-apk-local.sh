#!/bin/sh
# Build APK local bang gradle (khong dung EAS), kem tu kiem tra Goong Maptiles key.
# Dung: ./scripts/build-apk-local.sh
set -e
cd "$(dirname "$0")/.."

echo "== 1. Nap .env =="
if [ ! -f .env ]; then echo "THIEU .env (copy tu .env.example)"; exit 1; fi
set -a; . ./.env; set +a
case "$EXPO_PUBLIC_GOONG_MAPTILES_KEY" in
  ""|\$*|*"..."*) echo "LOI: EXPO_PUBLIC_GOONG_MAPTILES_KEY rong / literal / placeholder. Can Goong Maptiles Key (khong phai REST API key)."; exit 1;;
  [Yy][Oo][Uu][Rr]*|[Rr][Ee][Pp][Ll][Aa][Cc][Ee]*|[Cc][Hh][Aa][Nn][Gg][Ee]*|[Ee][Xx][Aa][Mm][Pp][Ll][Ee]*)
    echo "LOI: EXPO_PUBLIC_GOONG_MAPTILES_KEY con placeholder."; exit 1;;
  *) echo "OK: da co Goong Maptiles key.";;
esac

echo "== 1b. Kiem tra API URL (bake vao JS bundle luc build) =="
echo "EXPO_PUBLIC_URL=$EXPO_PUBLIC_URL"
echo "EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL"
case "$EXPO_PUBLIC_URL" in
  "") echo "LOI: EXPO_PUBLIC_URL rong -> app khong goi duoc API."; exit 1;;
  *example.com*) echo "LOI: EXPO_PUBLIC_URL con la placeholder example.com."; exit 1;;
esac
case "$EXPO_PUBLIC_API_URL" in
  "") echo "LOI: EXPO_PUBLIC_API_URL rong."; exit 1;;
  *example.com*) echo "LOI: EXPO_PUBLIC_API_URL con la placeholder example.com."; exit 1;;
esac
case "$EXPO_PUBLIC_URL$EXPO_PUBLIC_API_URL" in
  *localhost*|*127.0.0.1*|*10.0.2.2*)
    echo "WARN: URL dang la localhost/LAN -> chi chay tren emulator hoac cung wifi."
    echo "WARN: Cai APK len may that (4G) thi API chet. Doi sang https tunnel.";;
esac
case "$EXPO_PUBLIC_API_URL" in
  "$EXPO_PUBLIC_URL"*) echo "OK: API_URL khop goc PUBLIC_URL";;
  *) echo "WARN: EXPO_PUBLIC_API_URL khong bat dau bang EXPO_PUBLIC_URL (lech base).";;
esac
if command -v curl >/dev/null 2>&1; then
  HEALTH="$EXPO_PUBLIC_URL/api/v1/health"
  case "$EXPO_PUBLIC_API_URL" in
    */health) HEALTH="$EXPO_PUBLIC_API_URL";;
  esac
  echo "-- Ping $HEALTH (10s) --"
  curl -sS -o /dev/null -w "HTTP %{http_code}\n" --max-time 10 "$HEALTH" \
    || echo "WARN: khong ping duoc API (tunnel tat/het han? mo lai tunnel roi build lai)."
else
  echo "WARN: thieu curl -> bo qua ping API."
fi

echo "== 2. Prebuild android (nap MapLibre native + plugin) =="
npx expo prebuild -p android

echo "== 3. Gradle assembleRelease =="
./android/gradlew -p android assembleRelease
APK="android/app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || { echo "LOI: khong thay $APK"; exit 1; }

echo "== 4. SHA-1 cua cert ky APK (cho Google login neu can) =="
if [ -f android/keystore.properties ]; then
  KS_FILE=$(sed -n 's/^storeFile=//p' android/keystore.properties | tr -d '\r' | head -1)
  KS_PASS=$(sed -n 's/^storePassword=//p' android/keystore.properties | tr -d '\r' | head -1)
  KS_ALIAS=$(sed -n 's/^keyAlias=//p' android/keystore.properties | tr -d '\r' | head -1)
  case "$KS_FILE" in
    /*) KS_PATH="$KS_FILE" ;;
    *) KS_PATH="android/$KS_FILE" ;;
  esac
  echo "APK ky bang release keystore: $KS_PATH"
  keytool -list -v -keystore "$KS_PATH" -storepass "$KS_PASS" -alias "$KS_ALIAS" 2>/dev/null \
    | grep -E 'SHA1:|SHA256:' || true
  echo "-> Dung Google login: them SHA-1 nay vao OAuth Android client."
  echo "   -> Play App Signing: them ca SHA-1 do Play Console cap."
else
  echo "APK ky bang debug keystore (chua co android/keystore.properties):"
  keytool -list -v -keystore android/app/debug.keystore -alias androiddebugkey \
    -storepass android 2>/dev/null | grep -E 'SHA1:|SHA256:' || true
fi

echo ""
echo "XONG: $APK"
echo "Ban do nen Goong duoc bake luc build tu EXPO_PUBLIC_GOONG_MAPTILES_KEY."
echo "Neu map trong: kiem tra dang dung Goong Maptiles Key (khong phai REST API key),"
echo "  key con han muc va da build lai app native sau khi doi key."
