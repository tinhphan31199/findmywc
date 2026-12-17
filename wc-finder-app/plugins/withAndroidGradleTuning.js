// Local config plugin: giữ cấu hình giảm size APK sau `expo prebuild`
// (android/ bị gitignore nên sửa tay gradle.properties/build.gradle sẽ bị ghi đè).
// - Chỉ build arm64-v8a + armeabi-v7a (bỏ x86/x86_64 cho emulator).
// - Tắt giải mã GIF/WebP của Fresco vì mọi ảnh đi qua expo-image (Glide).
// - Loại libavif_android.so khỏi APK; scripts/patch-expo-image-avif.js tắt
//   đường dò AVIF trong Glide để ảnh thường không gọi native lib đã bỏ.
const { withAppBuildGradle, withGradleProperties } = require("@expo/config-plugins");

const PROPS = {
  reactNativeArchitectures: "arm64-v8a,armeabi-v7a",
  "expo.gif.enabled": "false",
  "expo.webp.enabled": "false",
};

const PACKAGING_JNI_ANCHOR = /(packagingOptions\s*\{\s*jniLibs\s*\{)/;

module.exports = function withAndroidGradleTuning(config) {
  config = withGradleProperties(config, (config) => {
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

  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== "groovy") {
      throw new Error(
        "[withAndroidGradleTuning] android/app/build.gradle must be Groovy.",
      );
    }
    const contents = config.modResults.contents;
    if (!contents.includes("libavif_android.so")) {
      if (!PACKAGING_JNI_ANCHOR.test(contents)) {
        throw new Error(
          "[withAndroidGradleTuning] packagingOptions.jniLibs block not found in android/app/build.gradle.",
        );
      }
      config.modResults.contents = contents.replace(
        PACKAGING_JNI_ANCHOR,
        '$1\n            excludes.add("**/libavif_android.so")',
      );
    }
    return config;
  });
};
