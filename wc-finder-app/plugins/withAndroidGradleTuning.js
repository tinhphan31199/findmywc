// Local config plugin: giữ cấu hình giảm size APK sau `expo prebuild`
// (android/ bị gitignore nên sửa tay gradle.properties/build.gradle sẽ bị ghi đè,
// kể cả khi build trên EAS cloud).
// - Chỉ build arm64-v8a + armeabi-v7a (bỏ x86/x86_64 cho emulator).
// - Tắt giải mã GIF/WebP của Fresco vì mọi ảnh đi qua expo-image (Glide).
// - Loại libavif_android.so khỏi APK; scripts/patch-expo-image-avif.js tắt
//   đường dò AVIF trong Glide để ảnh thường không gọi native lib đã bỏ.
// - SDK/target 36 + R8/shrink cho bản release.
// - Skip Kotlin metadata version check cho react-native-google-mobile-ads
//   (play-services-ads 25.4.0 chứa Kotlin metadata 2.3 > 2.0 của RN 0.79).
const {
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require("@expo/config-plugins");

const PROPS = {
  reactNativeArchitectures: "arm64-v8a,armeabi-v7a",
  "expo.gif.enabled": "false",
  "expo.webp.enabled": "false",
  "android.suppressUnsupportedCompileSdk": "36",
  "android.enableProguardInReleaseBuilds": "true",
  "android.enableShrinkResourcesInReleaseBuilds": "true",
};

const PACKAGING_JNI_ANCHOR = /(packagingOptions\s*\{\s*jniLibs\s*\{)/;
const EXPO_ROOT_PLUGIN_ANCHOR = /(apply plugin: ["']expo-root-project["'])/;
const KOTLIN_SKIP_MARKER = "-Xskip-metadata-version-check";

// Google Play (từ 31/8/2026) yêu cầu targetSdk 36; Expo SDK 53 mặc định 35
// nên override trước khi expo-root-project áp default (setIfNotExist).
const SDK_OVERRIDE = `// [withAndroidGradleTuning] SDK override trước khi expo-root-project áp default.
ext {
  compileSdkVersion = 36
  targetSdkVersion = 36
  buildToolsVersion = "36.0.0"
}

`;

// play-services-ads 25.4.0 (react-native-google-mobile-ads 16.5.0 pin) chứa
// Kotlin metadata 2.3, trong khi RN 0.79 compile bằng Kotlin 2.0.21
// -> "Module was compiled with an incompatible version of Kotlin".
// Chỉ module ads cần skip check; wrapper chỉ gọi API Java của GMS nên an toàn.
// Hạ SDK xuống 24.x không được vì wrapper dùng API mới
// `AgeRestrictedTreatment` (chỉ có từ 25.x).
const KOTLIN_SKIP_BLOCK = `// [withAndroidGradleTuning] skip Kotlin metadata check cho module ads.
subprojects { subproject ->
  if (subproject.name == "react-native-google-mobile-ads") {
    subproject.afterEvaluate {
      subproject.tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
        kotlinOptions.freeCompilerArgs += ["${KOTLIN_SKIP_MARKER}"]
      }
    }
  }
}

`;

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

  config = withProjectBuildGradle(config, (config) => {
    if (config.modResults.language !== "groovy") {
      throw new Error(
        "[withAndroidGradleTuning] android/build.gradle must be Groovy.",
      );
    }
    if (!EXPO_ROOT_PLUGIN_ANCHOR.test(config.modResults.contents)) {
      throw new Error(
        "[withAndroidGradleTuning] apply plugin expo-root-project not found in android/build.gradle.",
      );
    }
    let block = "";
    if (!config.modResults.contents.includes("ext {\n  compileSdkVersion = 36")) {
      block += SDK_OVERRIDE;
    }
    if (!config.modResults.contents.includes(KOTLIN_SKIP_MARKER)) {
      block += KOTLIN_SKIP_BLOCK;
    }
    if (block) {
      config.modResults.contents = config.modResults.contents.replace(
        EXPO_ROOT_PLUGIN_ANCHOR,
        block + "$1",
      );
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
