// Local config plugin: react-native-maps v1.20+ ships no Expo plugin,
// so inject com.google.android.geo.API_KEY into AndroidManifest from
// android.config.google.maps.apiKey. Survives `expo prebuild`.
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withAndroidMapsKey(config) {
  return withAndroidManifest(config, (config) => {
    const apiKey = config.android?.config?.google?.maps?.apiKey;
    const app = config.modResults.manifest.application?.[0];
    if (!app) return config;
    // Mặc định chặn cleartext (HTTPS-only). Chỉ bật khi dev LAN:
    // EXPO_PUBLIC_ALLOW_CLEARTEXT=1 + usesCleartextTraffic=true trong app.json.
    app.$ = app.$ || {};
    const allowCleartext =
      process.env.EXPO_PUBLIC_ALLOW_CLEARTEXT === "1" ||
      config.android?.usesCleartextTraffic === true;
    app.$["android:usesCleartextTraffic"] = allowCleartext ? "true" : "false";
    app["meta-data"] = app["meta-data"] || [];
    const existing = app["meta-data"].find(
      (m) => m.$?.["android:name"] === "com.google.android.geo.API_KEY",
    );
    if (existing) {
      existing.$["android:value"] = apiKey;
    } else {
      app["meta-data"].push({
        $: {
          "android:name": "com.google.android.geo.API_KEY",
          "android:value": apiKey,
        },
      });
    }
    return config;
  });
};
