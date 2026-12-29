// Local config plugin: quyền micro + query SpeechRecognizer cho tìm kiếm giọng nói.
// `expo-image-picker` (microphonePermission: false) hoặc blockedPermissions cũ
// có thể thêm RECORD_AUDIO với tools:node="remove"; plugin này chạy sau nên gỡ
// remove và khai báo quyền thường, kèm query android.speech.RecognitionService
// để SpeechRecognizer thấy dịch vụ nhận diện trên Android 11+.
const { withAndroidManifest } = require("@expo/config-plugins");

const RECORD_AUDIO = "android.permission.RECORD_AUDIO";
const RECOGNITION_SERVICE = "android.speech.RecognitionService";

module.exports = function withAndroidVoiceSearch(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;

    const permissions = Array.isArray(manifest["uses-permission"])
      ? manifest["uses-permission"]
      : [];
    manifest["uses-permission"] = [
      ...permissions.filter(
        (entry) => entry?.$?.["android:name"] !== RECORD_AUDIO,
      ),
      { $: { "android:name": RECORD_AUDIO } },
    ];

    const queries = Array.isArray(manifest.queries) ? manifest.queries : [];
    if (queries.length === 0) queries.push({});
    const intents = Array.isArray(queries[0].intent) ? queries[0].intent : [];
    const hasRecognition = intents.some((intent) =>
      (intent?.action ?? []).some(
        (action) => action?.$?.["android:name"] === RECOGNITION_SERVICE,
      ),
    );
    if (!hasRecognition) {
      intents.push({
        action: [{ $: { "android:name": RECOGNITION_SERVICE } }],
      });
    }
    queries[0].intent = intents;
    manifest.queries = queries;
    return config;
  });
};
