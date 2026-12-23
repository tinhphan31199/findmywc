import { Platform } from "react-native";
import * as Application from "expo-application";
import { api } from "./api";

// Kênh báo lỗi client tự host (không cần Sentry): crash render (ErrorBoundary)
// và lỗi JS chưa bắt (global handler) gửi về BE để log tập trung. Chỉ gửi ở
// bản release (__DEV__ = false → log Metro là đủ); lỗi khi gửi bị nuốt để
// không bao giờ gây vòng lặp crash.
const MAX_REPORTS_PER_SESSION = 10;
const DEDUPE_WINDOW_MS = 60_000;

let sent = 0;
const recent = new Map<string, number>();

function truncate(v: unknown, max: number): string {
  const s = typeof v === "string" ? v : String(v ?? "");
  return s.slice(0, max);
}

// Backend từ chối context JSON > 1000 ký tự (422) nên chừa biên an toàn.
const MAX_CONTEXT_JSON_CHARS = 900;

function sanitizeContext(
  context?: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!context) return out;
  for (const [k, v] of Object.entries(context)) {
    if (Object.keys(out).length >= 8) break;
    const key = truncate(k, 40);
    out[key] = truncate(v, 200);
    if (JSON.stringify(out).length > MAX_CONTEXT_JSON_CHARS) {
      delete out[key];
      break;
    }
  }
  return out;
}

export function reportClientError(
  kind: string,
  error: unknown,
  context?: Record<string, unknown>,
): void {
  if (__DEV__) return;
  if (sent >= MAX_REPORTS_PER_SESSION) return;
  const err = error instanceof Error ? error : new Error(String(error));
  const key = `${kind}:${err.message}`;
  const now = Date.now();
  const last = recent.get(key) ?? 0;
  if (now - last < DEDUPE_WINDOW_MS) return;
  recent.set(key, now);
  sent += 1;
  const payload = {
    kind: truncate(kind, 60),
    message: truncate(err.message || "Unknown error", 500),
    stack: truncate(err.stack ?? "", 4000),
    platform: Platform.OS,
    app_version: truncate(
      Application.nativeApplicationVersion ?? "unknown",
      40,
    ),
    context: sanitizeContext(context),
  };
  api.post("/client-errors", payload).catch(() => {});
}
