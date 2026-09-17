#!/bin/sh
# Build APK local bang gradle (khong dung EAS), kem tu kiem tra Maps key.
# Dung: ./scripts/build-apk-local.sh
set -e
cd "$(dirname "$0")/.."

echo "== 1. Nap .env =="
if [ ! -f .env ]; then echo "THIEU .env (copy tu .env.example)"; exit 1; fi
set -a; . ./.env; set +a
case "$GOOGLE_MAPS_ANDROID_KEY" in
  ""|\$*) echo "LOI: GOOGLE_MAPS_ANDROID_KEY rong hoac dang literal (\$...) -> APK se MAT customMapStyle."; exit 1;;
  AIza*) echo "OK: key prefix ${GOOGLE_MAPS_ANDROID_KEY%????????????????????????????}...";;
  *) echo "LOI: key khong dung dinh dang AIza..."; exit 1;;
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

echo "== 2. Prebuild android (nap key vao Manifest) =="
npx expo prebuild -p android
grep -q 'com.google.android.geo.API_KEY" android:value="AIza' android/app/src/main/AndroidManifest.xml \
  && echo "OK: Manifest co API key that" \
  || { echo "LOI: Manifest thieu key"; exit 1; }

echo "== 3. Gradle assembleRelease =="
./android/gradlew -p android assembleRelease
APK="android/app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || { echo "LOI: khong thay $APK"; exit 1; }

echo "== 4. Verify key trong APK =="
python3 - "$APK" <<'EOF'
import sys, zipfile, struct
z = zipfile.ZipFile(sys.argv[1])
raw = z.read('AndroidManifest.xml')
blob = raw.decode('utf-16-le', 'ignore')
assert 'com.google.android.geo.API_KEY' in blob, 'THIEU meta-data API_KEY'
assert 'AIza' in blob, 'THIEU gia tri AIza key'
print('OK: APK co com.google.android.geo.API_KEY + AIza key')
EOF

echo "== 5. SHA-1 dang ky keystore (add vao Cloud Console neu key restrict) =="
keytool -list -v -keystore android/app/debug.keystore -alias androiddebugkey \
  -storepass android 2>/dev/null | grep -E 'SHA1|SHA-256' || true

echo ""
echo "XONG: $APK"
echo "Neu map van mat style: Google Cloud Console -> Credentials -> key Android"
echo "  1) Bat 'Maps SDK for Android'.  2) Restriction phai chua package"
echo "     com.wcfinder.app + SHA-1 in o tren."
