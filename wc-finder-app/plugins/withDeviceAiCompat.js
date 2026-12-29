// Local config plugin: cho phép dùng ML Kit GenAI Prompt API (Gemini Nano)
// mà không nâng minSdkVersion toàn app.
// Hai AAR `com.google.mlkit:genai-prompt` / `genai-common` khai báo
// minSdkVersion 26; app vẫn giữ SDK tối thiểu thấp hơn để không loại người
// dùng Android 7.x, nên manifest cần tools:overrideLibrary. An toàn vì
// DeviceAIManager chặn mọi lời gọi SDK khi Build.VERSION.SDK_INT < 26 và
// DeviceAIService trả NOT_SUPPORTED (modules/device-ai/android/...).
const { withAndroidManifest } = require("@expo/config-plugins");

const LIBRARIES = ["com.google.mlkit.genai.prompt", "com.google.mlkit.genai.common"];
const ATTR = "tools:overrideLibrary";

module.exports = function withDeviceAiCompat(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const usesSdk = manifest["uses-sdk"]?.[0];
    if (!usesSdk) {
      manifest["uses-sdk"] = [{ $: { [ATTR]: LIBRARIES.join(",") } }];
      return config;
    }
    usesSdk.$ = usesSdk.$ || {};
    const existing = (usesSdk.$[ATTR] || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const merged = [...existing, ...LIBRARIES.filter((lib) => !existing.includes(lib))];
    usesSdk.$[ATTR] = merged.join(",");
    return config;
  });
};
