import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import {
  api,
  getToken,
  refreshAccessToken,
  setRefreshToken,
  setToken,
} from "./api";

// Backend spec section 26: browsing is guest, writes need a token.
// Anonymous device token, upgradeable to Google/Apple later.
const DEVICE_KEY = "wc_device_id";

// device_id ổn định theo máy (không đổi mỗi lần mở app), nếu không
// mỗi access token 15 phút hết hạn là user ẩn danh thành người mới,
// kéo theo kho yêu thích / lịch sử bị đổi liên tục.
// Lưu trong SecureStore; máy đã có id cũ trong AsyncStorage thì migrate
// sang rồi xoá bản plaintext. SecureStore lỗi -> giữ fallback AsyncStorage.
async function stableDeviceId(): Promise<string> {
  try {
    const sec = await SecureStore.getItemAsync(DEVICE_KEY);
    if (sec) return sec;
  } catch {
    // rơi xuống fallback
  }
  let id: string | null = null;
  try {
    id = await AsyncStorage.getItem(DEVICE_KEY);
  } catch {
    id = null;
  }
  if (!id) id = Crypto.randomUUID();
  try {
    await SecureStore.setItemAsync(DEVICE_KEY, id);
    AsyncStorage.removeItem(DEVICE_KEY).catch(() => {});
  } catch {
    try {
      await AsyncStorage.setItem(DEVICE_KEY, id);
    } catch {
      // không lưu được: vẫn dùng id tạm cho phiên này
    }
  }
  return id;
}

function clipMeta(value: string | null | undefined, max: number): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

// Metadata gửi kèm login/register/google để admin nhận diện ca đăng nhập.
export async function getDeviceMetadata(): Promise<{
  device_id?: string;
  device_name?: string;
  platform?: string;
  app_version?: string;
}> {
  const deviceId = await stableDeviceId().catch(() => undefined);
  const constants = Platform.constants as
    | {
        Model?: string;
        Brand?: string;
        Manufacturer?: string;
        systemName?: string;
      }
    | undefined;
  const brand = (constants?.Brand || constants?.Manufacturer || "").trim();
  const model = (constants?.Model || "").trim();
  const combined = [brand, model].filter(Boolean).join(" ");
  const deviceName =
    combined ||
    constants?.systemName ||
    Application.applicationName ||
    Platform.OS;
  return {
    device_id: clipMeta(deviceId, 128),
    device_name: clipMeta(deviceName, 120),
    platform: clipMeta(Platform.OS, 32),
    app_version: clipMeta(
      Application.nativeApplicationVersion ?? Constants.expoConfig?.version,
      40,
    ),
  };
}

let tokenInFlight: Promise<string> | null = null;
let mintInFlight: Promise<string | null> | null = null;
let ensureInFlight: Promise<void> | null = null;

// User đã đăng nhập từ bản cũ (token không có sid) mà chưa có phiên:
// nhờ server tạo user_sessions và đổi sang cặp token gắn sid để admin thấy/đá.
export function ensureUserSession(): Promise<void> {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = (async () => {
    const device = await getDeviceMetadata();
    const res = await api.post<{
      access_token?: string;
      refresh_token?: string;
    }>("/auth/session/ensure", device, true);
    if (res?.access_token) await setToken(res.access_token);
    if (res?.refresh_token) await setRefreshToken(res.refresh_token);
  })().finally(() => {
    ensureInFlight = null;
  });
  return ensureInFlight;
}

// Cấp token ẩn danh mới (không kèm Authorization nên không đệ quy 401).
// api.ts gọi lại hàm này khi request của khách bị 401 vì token cũ hết hạn.
export function mintAnonymousToken(): Promise<string | null> {
  if (mintInFlight) return mintInFlight;
  mintInFlight = (async () => {
    try {
      const deviceId = await stableDeviceId();
      const res = await api.post<{
        access_token: string;
        refresh_token?: string;
      }>("/auth/token", { device_id: deviceId });
      await setToken(res.access_token);
      if (res.refresh_token) await setRefreshToken(res.refresh_token);
      return res.access_token;
    } catch {
      return null;
    }
  })().finally(() => {
    mintInFlight = null;
  });
  return mintInFlight;
}

// Single-flight: Splash/Onboarding/MainTabs gọi cùng lúc lúc khởi động chỉ
// tạo 1 token ẩn danh thay vì nhiều request /auth/token trùng nhau.
export function ensureToken(): Promise<string> {
  if (tokenInFlight) return tokenInFlight;
  tokenInFlight = (async () => {
    const existing = await getToken();
    if (existing) return existing;
    // Access hết hạn nhưng còn refresh -> đổi access mới, giữ danh tính.
    const refreshed = await refreshAccessToken();
    if (refreshed) return refreshed;
    const minted = await mintAnonymousToken();
    if (!minted) throw new Error("Không tạo được phiên ẩn danh.");
    return minted;
  })().finally(() => {
    tokenInFlight = null;
  });
  return tokenInFlight;
}
