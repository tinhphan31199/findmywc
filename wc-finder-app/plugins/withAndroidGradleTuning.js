// Local config plugin: giữ cấu hình giảm size APK sau `expo prebuild`
// (android/ bị gitignore nên sửa tay gradle.properties sẽ bị ghi đè).
// - Chỉ build arm64-v8a + armeabi-v7a (bỏ x86/x86_64 cho emulator).
// - Tắt giải mã GIF/WebP của Fresco vì mọi ảnh đi qua expo-image (Glide).
const { withGradleProperties } = require("@expo/config-plugins");

const PROPS = {
  reactNativeArchitectures: "arm64-v8a,armeabi-v7a",
  "expo.gif.enabled": "false",
  "expo.webp.enabled": "false",
};

module.exports = function withAndroidGradleTuning(config) {
  return withGradleProperties(config, (config) => {
    for (const [key, value] of Object.entries(PROPS)) {
      const existing = config.modResults.find(
        (item) => item.type === "property" && item.key === key,
      );
      if (existing) {
        existing.value = value;
      } else {
        config.modResults.push({ type: "property", key, value });
      }
    }
    return config;
  });
};
