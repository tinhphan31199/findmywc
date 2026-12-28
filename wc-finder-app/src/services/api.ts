import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import {
  reportNetworkFailure,
  reportNetworkSuccess,
} from "../stores/connectivity";

// 10.0.2.2 chỉ tồn tại trên Android emulator; localhost chỉ tới được
// từ iOS simulator / máy host. Normalize chéo để cùng 1 .env chạy được
// cả 2 emulator. Máy thật (không phải emulator) thì bắt buộc dùng IP LAN
// của máy host, VD: EXPO_PUBLIC_API_URL=http://192.168.1.x:8000/api/v1
function normalizeApiBase(raw: string): string {
  if (Platform.OS === "android" && /localhost|127\.0\.0\.1/.test(raw)) {
    return raw.replace("localhost", "10.0.2.2").replace("127.0.0.1", "10.0.2.2");
  }
  if (Platform.OS === "ios" && /10\.0\.2\.2/.test(raw)) {
    return raw.replace("10.0.2.2", "localhost");
  }
  return raw;
}

// Overridable without rebuild: EXPO_PUBLIC_API_URL=http://<lan-ip>:8000/api/v1
// Android emulator: http://10.0.2.2:8000/api/v1 | iOS simulator: http://localhost:8000/api/v1
// Máy thật: http://<lan-ip>:8000/api/v1
// Bản release (__DEV__ = false) KHÔNG fallback localhost: thiếu env thì
// API_BASE rỗng và request báo lỗi cấu hình thay vì gọi nhầm máy dev.
const DEV_BASE =
  Platform.OS === "android"
    ? "http://10.0.2.2:8000/api/v1"
    : "http://localhost:8000/api/v1";
const ENV_BASE = (process.env.EXPO_PUBLIC_API_URL ?? "").trim();
export const API_BASE = normalizeApiBase(
  ENV_BASE || (__DEV__ ? DEV_BASE : ""),
);

if (__DEV__) {
  console.log("[api] API_BASE =", API_BASE);
}

// Domain xem ảnh qua BE do FE quyết định (BE chỉ lưu key/path trong DB,
// ảnh trả về dạng {base}/api/v1/photos/view?key=...).
// Gán trực tiếp không cần rebuild: EXPO_PUBLIC_URL=https://<tunnel>.trycloudflare.com
// (có thể kèm hoặc không kèm /api/v1, BE tự chuẩn hóa).
function resolveAssetBase(): string | undefined {
  const override =
    process.env.EXPO_PUBLIC_URL ?? process.env.EXPO_PUBLIC_ASSET_BASE;
  if (override) return override.replace(/\/+$/, "");
  // Mặc định: cùng origin với API (bỏ /api/v1 ở đuôi).
  const noSlash = API_BASE.replace(/\/+$/, "");
  return noSlash.replace(/\/api\/v1$/, "") || undefined;
}
export const ASSET_BASE = resolveAssetBase();

const TOKEN_KEY = "wc_token";
const REFRESH_KEY = "wc_refresh_token";

// "Ghi nhớ đăng nhập": persist = SecureStore (sống qua restart),
// memory = chỉ giữ trong RAM (tắt app là mất, lần sau phải đăng nhập lại).
let persistTokens = true;
let memToken: string | null = null;
let memRefresh: string | null = null;

export function setTokenPersistence(persist: boolean): void {
  persistTokens = persist;
  if (!persist) {
    // Xoá dư lượng phiên cũ để restart không "sống lại" session cũ.
    SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
    SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => {});
  }
}

export async function getToken(): Promise<string | null> {
  if (memToken) return memToken;
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setToken(token: string): Promise<void> {
  memToken = token;
  if (persistTokens) await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getRefreshToken(): Promise<string | null> {
  if (memRefresh) return memRefresh;
  try {
    return await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    return null;
  }
}

export async function setRefreshToken(token: string): Promise<void> {
  memRefresh = token;
  if (persistTokens) await SecureStore.setItemAsync(REFRESH_KEY, token);
}

export async function clearTokens(): Promise<void> {
  memToken = null;
  memRefresh = null;
  persistTokens = true;
  try {
    await Promise.all([
      SecureStore.deleteItemAsync(TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_KEY),
    ]);
  } catch {
    // fail-soft khi logout
  }
}

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    super(`API ${status}`);
    this.status = status;
    this.body = body;
  }
}

let refreshInFlight: Promise<string | null> | null = null;

// stores/session.ts đăng ký listener này (api.ts không import store để
// tránh vòng import) để đá user về Login khi phiên chết hẳn.
let sessionExpiredListener: (() => void) | null = null;

export function setSessionExpiredListener(fn: (() => void) | null): void {
  sessionExpiredListener = fn;
}

// Khách (token ẩn danh) bị 401 vì token cũ/hết hạn: cấp lại token ẩn danh
// rồi retry thay vì kẹt 401 mãi. signedInProbe để phân biệt khách với tài
// khoản thật vừa bị đá về Login (không được âm thầm ghi bằng token khách).
let anonymousReauth: (() => Promise<string | null>) | null = null;
let signedInProbe: (() => boolean) | null = null;

export function setAnonymousReauth(
  mint: () => Promise<string | null>,
  probe: () => boolean,
): void {
  anonymousReauth = mint;
  signedInProbe = probe;
}

// Single-flight: nhiều request 401 cùng lúc chỉ gọi /auth/refresh 1 lần.
// Chỉ xoá token + báo hết phiên khi refresh bị từ chối dứt khoát (400/401/
// 403/422: hết hạn, sai chữ ký, bị thu hồi sau reset mật khẩu...); lỗi
// mạng/5xx/408/429 (rate limit) giữ token để lần sau thử lại, không đá oan.
export function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refresh = await getRefreshToken();
    if (!refresh) {
      // Không còn refresh token để gia hạn -> phiên chết hẳn.
      sessionExpiredListener?.();
      return null;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
        signal: controller.signal,
      });
      reportNetworkSuccess();
      if (r.ok) {
        const data = (await r.json().catch(() => null)) as {
          access_token?: string;
          refresh_token?: string;
        } | null;
        if (data?.access_token) {
          await setToken(data.access_token);
          // BE có thể xoay refresh token mới -> lưu luôn để không mất phiên.
          if (data.refresh_token) await setRefreshToken(data.refresh_token);
          return data.access_token;
        }
        return null;
      }
      if (
        r.status === 400 ||
        r.status === 401 ||
        r.status === 403 ||
        r.status === 422
      ) {
        await clearTokens();
        sessionExpiredListener?.();
      }
      return null;
    } catch {
      reportNetworkFailure();
      return null;
    } finally {
      clearTimeout(timeout);
    }
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  auth: boolean = false,
  _retried = false,
  timeoutMs: number = 15000,
): Promise<T> {
  if (!API_BASE) {
    throw new Error(
      "Ứng dụng chưa được cấu hình máy chủ. Vui lòng cập nhật ứng dụng.",
    );
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (auth) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const url = `${API_BASE}${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, signal: controller.signal });
    reportNetworkSuccess();
  } catch (e) {
    reportNetworkFailure();
    if (__DEV__) console.log(`[api] network failed: ${url}`, e);
    throw new Error(
      "Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.",
    );
  } finally {
    clearTimeout(timeout);
  }
  // 401 + có refresh token -> thử refresh 1 lần rồi retry request gốc.
  // Khách không có refresh hợp lệ -> cấp lại token ẩn danh rồi retry.
  if (res.status === 401 && auth && !_retried) {
    const wasSignedIn = signedInProbe ? signedInProbe() : true;
    const refreshed = await refreshAccessToken();
    if (refreshed) return request<T>(path, init, auth, true, timeoutMs);
    if (!wasSignedIn && anonymousReauth) {
      const minted = await anonymousReauth();
      if (minted) return request<T>(path, init, auth, true, timeoutMs);
    }
  }
  const text = await res.text().catch(() => "");
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      // Proxy/tunnel có thể trả HTML/text (502...) -> giữ nguyên text làm detail.
      body = { detail: text.slice(0, 500) };
    }
  }
  if (!res.ok) throw new ApiError(res.status, body ?? { detail: text });
  return (body as T) ?? ({} as T);
}

export const api = {
  get: <T>(path: string, auth = false, timeoutMs = 15000) =>
    request<T>(path, {}, auth, false, timeoutMs),
  post: <T>(path: string, payload: unknown, auth = false) =>
    request<T>(path, { method: "POST", body: JSON.stringify(payload) }, auth),
  patch: <T>(path: string, payload: unknown, auth = false) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(payload) }, auth),
  put: <T>(path: string, payload: unknown, auth = false) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(payload ?? {}) }, auth),
  delete: <T>(path: string, auth = false) =>
    request<T>(path, { method: "DELETE" }, auth),
};

async function postWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function postLogout(token: string): Promise<Response> {
  return postWithTimeout(
    `${API_BASE}/auth/logout`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    },
    6000,
  );
}

async function renewAccessForLogout(
  refreshToken: string,
): Promise<string | null> {
  const r = await postWithTimeout(
    `${API_BASE}/auth/refresh`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    },
    6000,
  );
  if (!r.ok) return null;
  const data = (await r.json().catch(() => null)) as {
    access_token?: string;
  } | null;
  return data?.access_token ?? null;
}

// Thu hồi phiên hiện tại trên server khi user chủ động đăng xuất.
// Dùng fetch riêng với token đã chụp sẵn để không đụng token storage và
// không kích hoạt luồng "hết phiên" khi đang logout. Best-effort, nuốt lỗi.
async function revokeSessionTokens(
  access: string | null,
  refresh: string | null,
): Promise<void> {
  if (!API_BASE) return;
  try {
    if (access) {
      const res = await postLogout(access);
      if (res.ok) return;
      if (res.status !== 401) return;
    }
    if (!refresh) return;
    const renewed = await renewAccessForLogout(refresh);
    if (renewed) await postLogout(renewed);
  } catch {
    // Mất mạng / timeout: local đã đăng xuất, không chặn user.
  }
}

// Chụp token trước khi xoá local để vẫn gọi được /auth/logout.
export async function clearTokensAndRevokeSession(): Promise<void> {
  let access: string | null = null;
  let refresh: string | null = null;
  try {
    [access, refresh] = await Promise.all([getToken(), getRefreshToken()]);
  } catch {
    // vẫn xoá token local
  }
  await clearTokens();
  void revokeSessionTokens(access, refresh);
}

export function healthCheck(
  timeoutMs: number = 15000,
): Promise<{ status: string }> {
  return api.get<{ status: string }>("/health", false, timeoutMs);
}
