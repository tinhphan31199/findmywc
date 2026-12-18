// Local config plugin: chặn cleartext (HTTPS-only) trên AndroidManifest.
// Chỉ bật khi dev LAN: EXPO_PUBLIC_ALLOW_CLEARTEXT=1 +
// android.usesCleartextTraffic=true trong app.json. Survives `expo prebuild`.
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withAndroidCleartext(config) {
  return withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application?.[0];
    if (!app) return config;
    app.$ = app.$ || {};
    const allowCleartext =
      process.env.EXPO_PUBLIC_ALLOW_CLEARTEXT === "1" ||
      config.android?.usesCleartextTraffic === true;
    app.$["android:usesCleartextTraffic"] = allowCleartext ? "true" : "false";
    return config;
  });
};
