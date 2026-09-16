import * as Sentry from "@sentry/react-native";

let initialized = false;

// Khởi tạo Sentry nếu có DSN (EXPO_PUBLIC_SENTRY_DSN).
// Không có DSN -> fail-soft, app chạy bình thường, ErrorBoundary vẫn hiện UI.
export function initSentry(): void {
  if (initialized) return;
  initialized = true;
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) {
    if (__DEV__) console.log("[sentry] disabled (no EXPO_PUBLIC_SENTRY_DSN)");
    return;
  }
  Sentry.init({
    dsn,
    // Sample vừa đủ cho app nhỏ: crash 100%, perf 20%.
    tracesSampleRate: 0.2,
    enableAutoSessionTracking: true,
  });
}

export function reportError(error: unknown, context?: Record<string, unknown>): void {
  try {
    if (process.env.EXPO_PUBLIC_SENTRY_DSN) {
      Sentry.captureException(error, context ? { extra: context } : undefined);
    }
  } catch {
    // Không để reporter làm crash app.
  }
}
