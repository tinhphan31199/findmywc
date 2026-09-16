// Expo env interpolation: app.json không expand $VAR,
// nên dùng app.config.js để inject Maps keys từ EAS secrets / env lúc build.
const base = require("./app.json").expo;

// EAS_PROJECT_ID trong env (nếu có) thắng giá trị commit trong app.json.
const projectId =
  process.env.EAS_PROJECT_ID || base.extra?.eas?.projectId || "";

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
    ios: {
      ...base.ios,
      // Google OAuth URL scheme cũng đọc từ env để xoay key không cần sửa code.
      scheme: process.env.GOOGLE_IOS_SCHEME
        ? [process.env.GOOGLE_IOS_SCHEME]
        : base.ios?.scheme,
      config: {
        ...base.ios?.config,
        googleMapsApiKey:
          process.env.GOOGLE_MAPS_IOS_KEY ||
          base.ios?.config?.googleMapsApiKey ||
          "",
      },
    },
    android: {
      ...base.android,
      config: {
        ...base.android?.config,
        google: {
          ...base.android?.config?.google,
          maps: {
            apiKey:
              process.env.GOOGLE_MAPS_ANDROID_KEY ||
              base.android?.config?.google?.maps?.apiKey ||
              "",
          },
        },
      },
    },
  },
};
