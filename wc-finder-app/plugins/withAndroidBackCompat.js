// Local config plugin: giữ back kiểu cũ (onBackPressed) trên Android 16.
// App targetSdk 36 + Android 16 bật predictive back mặc định, hệ thống không
// gọi onBackPressed/KEYCODE_BACK nữa -> BackHandler của RN 0.79 không chạy
// (mất dialog xác nhận thoát app ở MainTabs). Expo SDK 53 chưa đọc field
// `android.predictiveBackGestureEnabled` trong app.json lúc prebuild nên phải
// tự set opt-out theo tài liệu Android 16. android:enableOnBackInvokedCallback
// = false trên <application> khôi phục dispatch về onBackPressed.
// Bỏ plugin này khi nâng react-native >= 0.81 (BackHandler hỗ trợ predictive back).
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withAndroidBackCompat(config) {
  return withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application?.[0];
    if (!app) return config;
    app.$ = app.$ || {};
    app.$["android:enableOnBackInvokedCallback"] = "false";
    return config;
  });
};
