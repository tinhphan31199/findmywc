// Expo env interpolation: app.json không expand $VAR,
// nên dùng app.config.js để inject Maps keys từ EAS secrets / env lúc build.
const base = require("./app.json").expo;

// EAS_PROJECT_ID trong env (nếu có) thắng giá trị commit trong app.json.
const projectId =
  process.env.EAS_PROJECT_ID || base.extra?.eas?.projectId || "";

// Crown: key Maps mà rỗng hoặc còn dạng literal "$..." thì bản release sẽ
// mất customMapStyle (Google SDK bỏ qua style khi auth fail) — warn thật to
// ngay lúc prebuild để không ship APK lỗi im lặng.
function resolveMapsKey(envName, fallback) {
  const fromEnv = process.env[envName] || "";
  const value = fromEnv || fallback || "";
  if (!value || value.startsWith("$")) {
    console.warn(
      `[app.config] WARN: ${envName} thieu (fallback="${fallback}"). ` +
        `APK build ra se MAT customMapStyle (map ve mau mac dinh). ` +
        `Local: dien .env. EAS cloud: eas secret:create --name ${envName} --value ...`,
    );
    return "";
  }
  return value;
}

const androidMapsKey = resolveMapsKey(
  "GOOGLE_MAPS_ANDROID_KEY",
  base.android?.config?.google?.maps?.apiKey,
);
const iosMapsKey = resolveMapsKey(
  "GOOGLE_MAPS_IOS_KEY",
  base.ios?.config?.googleMapsApiKey,
);

// AdMob App ID (Android): plugin chèn meta-data lúc prebuild. Env thắng giá
// trị mặc định — mặc định là TEST App ID của Google, thay bằng app id thật
// trong .env (ADMOB_ANDROID_APP_ID) khi phát hành.
const admobAppId =
  process.env.ADMOB_ANDROID_APP_ID || "ca-app-pub-3940256099942544~3347511713";

module.exports = {
  expo: {
    ...base,
    updates: {
      ...base.updates,
      url: projectId ? `https://u.expo.dev/${projectId}` : base.updates?.url,
    },
    extra: {
      ...base.extra,
      eas: { ...base.extra?.eas, projectId },
    },
    plugins: (base.plugins || []).map((p) =>
      Array.isArray(p) && p[0] === "react-native-google-mobile-ads"
        ? [p[0], { ...p[1], androidAppId: admobAppId }]
        : p,
    ),
    ios: {
      ...base.ios,
      // Google OAuth URL scheme cũng đọc từ env để xoay key không cần sửa code.
      scheme: process.env.GOOGLE_IOS_SCHEME
        ? [process.env.GOOGLE_IOS_SCHEME]
        : base.ios?.scheme,
      config: {
        ...base.ios?.config,
        googleMapsApiKey: iosMapsKey,
      },
    },
    android: {
      ...base.android,
      config: {
        ...base.android?.config,
        google: {
          ...base.android?.config?.google,
          maps: {
            apiKey: androidMapsKey,
          },
        },
      },
    },
  },
};
