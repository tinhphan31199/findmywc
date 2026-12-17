import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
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
async function stableDeviceId(): Promise<string> {
  let id = await AsyncStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = Crypto.randomUUID();
    await AsyncStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

let tokenInFlight: Promise<string> | null = null;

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
    const deviceId = await stableDeviceId();
    const res = await api.post<{
      access_token: string;
      refresh_token?: string;
    }>("/auth/token", { device_id: deviceId });
    await setToken(res.access_token);
    if (res.refresh_token) await setRefreshToken(res.refresh_token);
    return res.access_token;
  })().finally(() => {
    tokenInFlight = null;
  });
  return tokenInFlight;
}
