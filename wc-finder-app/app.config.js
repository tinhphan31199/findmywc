// Expo env interpolation: app.json không expand $VAR,
// nên app.config.js inject projectId / AdMob App ID / OAuth scheme từ env.
const base = require("./app.json").expo;

// EAS_PROJECT_ID trong env (nếu có) thắng giá trị commit trong app.json.
const projectId =
  process.env.EAS_PROJECT_ID || base.extra?.eas?.projectId || "";

// Goong Maptiles key là EXPO_PUBLIC_* nên Metro inline vào bundle lúc build.
// Chỉ warn thiếu để không ship APK bản đồ trắng; key thật điền .env local
// hoặc EAS env/secret cloud. Không in giá trị key ra log.
function hasGoongMaptilesKey() {
  const raw = (process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY || "").trim();
  return (
    !!raw &&
    !raw.startsWith("$") &&
    !raw.includes("...") &&
    !/^(your|replace|change|example)/i.test(raw)
  );
}
if (!hasGoongMaptilesKey()) {
  console.warn(
    "[app.config] WARN: EXPO_PUBLIC_GOONG_MAPTILES_KEY thiếu hoặc còn " +
      "placeholder. App sẽ hiện hướng dẫn thay vì bản đồ Goong. Điền Goong " +
      "Maptiles Key (không phải REST API key) vào .env local hoặc EAS env.",
  );
}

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
    },
  },
};
