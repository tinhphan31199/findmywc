// Expo env interpolation: app.json không expand $VAR,
// nên app.config.js inject projectId / AdMob App ID / OAuth scheme từ env.
const base = require("./app.json").expo;

// EAS_PROJECT_ID trong env (nếu có) thắng giá trị commit trong app.json.
const projectId =
  process.env.EAS_PROJECT_ID || base.extra?.eas?.projectId || "";

const GOOGLE_TEST_ADMOB_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const GOOGLE_TEST_ADMOB_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";
const GOOGLE_TEST_ADMOB_BANNER_UNIT = "ca-app-pub-3940256099942544/6300978111";

function envValue(name) {
  return (process.env[name] || "").trim();
}

// Goong Maptiles key là EXPO_PUBLIC_* nên Metro inline vào bundle lúc build.
// Chỉ warn thiếu để không ship APK bản đồ trắng; key thật điền .env local
// hoặc EAS env/secret cloud. Không in giá trị key ra log.
function hasGoongMaptilesKey() {
  const raw = envValue("EXPO_PUBLIC_GOONG_MAPTILES_KEY");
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

// Build production phải fail-fast khi thiếu/sai cấu hình công khai: tránh
// ship bản release chạy URL dev http, key bản đồ placeholder hoặc ID AdMob
// test (Google sẽ khoá tài khoản nếu phát hành với ID test).
function assertProductionEnv() {
  const errors = [];
  for (const name of ["EXPO_PUBLIC_API_URL", "EXPO_PUBLIC_URL"]) {
    const value = envValue(name);
    if (!value) errors.push(`${name} thiếu`);
    else if (!/^https:\/\//i.test(value)) errors.push(`${name} phải là https://`);
  }
  if (!hasGoongMaptilesKey()) {
    errors.push("EXPO_PUBLIC_GOONG_MAPTILES_KEY thiếu hoặc còn placeholder");
  }
  for (const name of ["EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID"]) {
    if (!envValue(name)) errors.push(`${name} thiếu`);
  }
  const admobAppId = envValue("ADMOB_ANDROID_APP_ID");
  if (!admobAppId) errors.push("ADMOB_ANDROID_APP_ID thiếu");
  else if (admobAppId === GOOGLE_TEST_ADMOB_APP_ID) {
    errors.push("ADMOB_ANDROID_APP_ID đang là ID test của Google");
  } else if (!/^ca-app-pub-\d{16}[~/]\d{10}$/.test(admobAppId)) {
    errors.push("ADMOB_ANDROID_APP_ID sai định dạng");
  }
  const bannerUnit = envValue("EXPO_PUBLIC_ADMOB_BANNER_UNIT");
  if (!bannerUnit) errors.push("EXPO_PUBLIC_ADMOB_BANNER_UNIT thiếu");
  else if (bannerUnit === GOOGLE_TEST_ADMOB_BANNER_UNIT) {
    errors.push("EXPO_PUBLIC_ADMOB_BANNER_UNIT đang là ID test của Google");
  } else if (!/^ca-app-pub-\d{16}[~/]\d{10}$/.test(bannerUnit)) {
    errors.push("EXPO_PUBLIC_ADMOB_BANNER_UNIT sai định dạng");
  }
  if (errors.length) {
    throw new Error(
      "[app.config] Build production thiếu cấu hình bắt buộc: " +
        errors.join("; ") +
        ". Kiểm tra EAS environment `production`.",
    );
  }
}
if (process.env.EAS_BUILD_PROFILE === "production") {
  assertProductionEnv();
}

// AdMob App ID: plugin chèn meta-data lúc prebuild. Env thắng giá trị mặc
// định — mặc định là TEST App ID của Google cho dev/preview local; bản
// production bị chặn ở assertProductionEnv nếu vẫn dùng ID test.
const admobAppId =
  envValue("ADMOB_ANDROID_APP_ID") || GOOGLE_TEST_ADMOB_APP_ID;
const admobIosAppId =
  envValue("ADMOB_IOS_APP_ID") || GOOGLE_TEST_ADMOB_IOS_APP_ID;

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
        ? [p[0], { ...p[1], androidAppId: admobAppId, iosAppId: admobIosAppId }]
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
