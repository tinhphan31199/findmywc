import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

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
const DEFAULT_BASE =
  Platform.OS === "android"
    ? "http://10.0.2.2:8000/api/v1"
    : "http://localhost:8000/api/v1";
export const API_BASE = normalizeApiBase(
  process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_BASE,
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

export async function getToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  await AsyncStorage.setItem(TOKEN_KEY, token);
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

async function request<T>(
  path: string,
  init: RequestInit = {},
  auth: boolean = false,
): Promise<T> {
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
  const timeout = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, signal: controller.signal });
  } catch (e) {
    console.log(`[api] network failed: ${url}`, e);
    throw new Error(
      `Không kết nối được API (${API_BASE}). ` +
        `Emulator dùng http://10.0.2.2:8000, máy thật dùng IP LAN.`,
    );
  } finally {
    clearTimeout(timeout);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export const api = {
  get: <T>(path: string, auth = false) => request<T>(path, {}, auth),
  post: <T>(path: string, payload: unknown, auth = false) =>
    request<T>(path, { method: "POST", body: JSON.stringify(payload) }, auth),
  patch: <T>(path: string, payload: unknown, auth = false) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(payload) }, auth),
};

export function healthCheck(): Promise<{ status: string }> {
  return api.get<{ status: string }>("/health");
}
