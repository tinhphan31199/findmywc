// Local config plugin: tắt đo text theo ink bounds (useBoundsForWidth) trên
// Android 15+ để dấu tiếng Việt chồng tầng (ở, ế, ữ...) không bị cắt ở
// chip/pill ôm sát chữ. android/ bị gitignore nên phải giữ qua `expo prebuild`.
// Tham chiếu: react-native#53286.
const { withAndroidStyles } = require("@expo/config-plugins");

const APP_THEME = "AppTheme";
const STYLE_NAME = "Widget.App.TextView";
const STYLE_PARENT = "Widget.AppCompat.TextView";
const TARGET_API = "35";
const ITEMS = {
  "android:useBoundsForWidth": "false",
  "android:elegantTextHeight": "false",
  "android:shiftDrawingOffsetForStartOverhang": "false",
  "android:useLocalePreferredLineHeightForMinimum": "false",
};

function upsertItem(style, name, value, targetApi) {
  style.item = style.item ?? [];
  const existing = style.item.find((item) => item?.$?.name === name);
  if (existing) {
    existing._ = value;
    if (targetApi && existing.$) existing.$["tools:targetApi"] = targetApi;
    return;
  }
  style.item.push({
    _: value,
    $: { name, ...(targetApi ? { "tools:targetApi": targetApi } : {}) },
  });
}

module.exports = function withAndroidTextMetrics(config) {
  return withAndroidStyles(config, (config) => {
    const resources = config.modResults.resources;
    if (!resources) return config;
    if (!resources.$) resources.$ = {};
    if (!resources.$["xmlns:tools"]) {
      resources.$["xmlns:tools"] = "http://schemas.android.com/tools";
    }
    resources.style = resources.style ?? [];

    let textViewStyle = resources.style.find((s) => s?.$?.name === STYLE_NAME);
    if (!textViewStyle) {
      textViewStyle = {
        $: { name: STYLE_NAME, parent: STYLE_PARENT },
        item: [],
      };
      resources.style.push(textViewStyle);
    } else if (textViewStyle.$ && !textViewStyle.$.parent) {
      textViewStyle.$.parent = STYLE_PARENT;
    }
    for (const [name, value] of Object.entries(ITEMS)) {
      upsertItem(textViewStyle, name, value, TARGET_API);
    }

    const theme = resources.style.find((s) => s?.$?.name === APP_THEME);
    if (theme) {
      upsertItem(theme, "android:textViewStyle", `@style/${STYLE_NAME}`);
    }
    return config;
  });
};
