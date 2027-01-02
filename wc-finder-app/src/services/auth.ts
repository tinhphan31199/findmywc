import {
  ApiError,
  api,
  setRefreshToken,
  setToken,
  setTokenPersistence,
} from "./api";
import { isValidEmail } from "../utils/validation";
import { useSession } from "../stores/session";
import { getDeviceMetadata } from "./session";

// Giữ export cũ để các màn hình đang import từ services/auth không vỡ.
export { isValidEmail };

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
}

interface AuthResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  user: AuthUser;
}

// Google OAuth client IDs (Google Cloud Console → Google Auth Platform).
//
// QUAN TRỌNG — flow browser (PKCE) của expo-auth-session chỉ chạy được với
// client loại "iOS": Google từ chối custom URI scheme với client loại
// Android ("Custom URI scheme is not enabled for your Android client").
// Vì vậy Android dùng chung client iOS (Bundle ID com.wcfinder.app).
// Client Android (Package + SHA-1) chỉ dùng được với Google Sign-In SDK
// (chưa tích hợp); client Web chỉ dùng cho web platform.
export const GOOGLE_IOS_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "";
export const GOOGLE_ANDROID_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? "";
export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";

// Native redirect URI gửi cho Google, dùng chung cho cả iOS lẫn Android:
// reversed client ID + ":/oauthredirect" (đúng định dạng Google yêu cầu cho
// client loại iOS). Scheme phải trùng với app.json ios.scheme và
// android.intentFilters để browser mở lại được app.
// Ghi đè khi xoay key: EXPO_PUBLIC_GOOGLE_NATIVE_SCHEME.
export function googleNativeScheme(platform: "ios" | "android"): string {
  const override = process.env.EXPO_PUBLIC_GOOGLE_NATIVE_SCHEME;
  if (override) return override;
  const clientId =
    platform === "ios" ? GOOGLE_IOS_CLIENT_ID : GOOGLE_ANDROID_CLIENT_ID;
  if (clientId) {
    return `com.googleusercontent.apps.${clientId.split(".")[0]}:/oauthredirect`;
  }
  return "com.wcfinder.app:/oauthredirect";
}

// Expo Go không mở được redirect scheme custom (auth proxy đã bị Expo
// gỡ từ SDK mới) nên Google login trong Expo Go LUÔN lỗi 400.
// Bắt buộc test bằng Development Build (npx expo run:android/ios).
export function isExpoGo(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require("expo-constants").default;
    return Constants?.appOwnership === "expo";
  } catch {
    return false;
  }
}

async function persist(res: AuthResponse, remember = true): Promise<AuthUser> {
  // remember=false: token chỉ nằm trong RAM, tắt app là phải đăng nhập lại.
  setTokenPersistence(remember);
  await setToken(res.access_token);
  if (res.refresh_token) await setRefreshToken(res.refresh_token);
  const name = res.user.name || res.user.email.split("@")[0];
  // signIn đồng thời chuyển kho yêu thích / lịch sử sang tài khoản này,
  // mọi API có auth sau đó đều dùng JWT của tài khoản.
  await useSession.getState().signIn(name, res.user.email, res.user.id, remember);
  return res.user;
}

export async function register(
  email: string,
  password: string,
  remember = true,
): Promise<AuthUser> {
  const device = await getDeviceMetadata();
  const res = await api.post<AuthResponse>("/auth/register", {
    email: email.trim(),
    password,
    name: email.split("@")[0],
    ...device,
  });
  return persist(res, remember);
}

export async function login(
  email: string,
  password: string,
  remember = true,
): Promise<AuthUser> {
  const device = await getDeviceMetadata();
  const res = await api.post<AuthResponse>("/auth/login", {
    email: email.trim(),
    password,
    ...device,
  });
  return persist(res, remember);
}

export async function loginWithGoogle(
  idToken: string,
  remember = true,
): Promise<AuthUser> {
  const device = await getDeviceMetadata();
  const res = await api.post<AuthResponse>("/auth/google", {
    id_token: idToken,
    ...device,
  });
  return persist(res, remember);
}

export function googleClientIdForPlatform(
  platform: "ios" | "android",
): string {
  return platform === "ios"
    ? GOOGLE_IOS_CLIENT_ID
    : GOOGLE_ANDROID_CLIENT_ID;
}

export async function ensureAnonymous(deviceId: string): Promise<string> {
  const res = await api.post<{
    access_token: string;
    refresh_token?: string;
    token_type: string;
  }>("/auth/anonymous", { device_id: deviceId });
  await setToken(res.access_token);
  if (res.refresh_token) await setRefreshToken(res.refresh_token);
  return res.access_token;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await api.post<{ ok: boolean }>("/auth/forgot", { email: email.trim() });
}

export async function resetPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  await api.post<{ ok: boolean }>("/auth/reset", {
    email: email.trim(),
    code: code.trim(),
    new_password: newPassword,
  });
}

// Shared Vietnamese error messages for auth screens.
export function authErrorMessage(
  e: unknown,
  unauthorized = "Email hoặc mật khẩu chưa đúng.",
): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return unauthorized;
    if (e.status === 409) return "Email này đã được đăng ký.";
    if (e.status === 503) {
      const detail = (e.body as { detail?: unknown })?.detail;
      return typeof detail === "string"
        ? detail
        : "Máy chủ chưa sẵn sàng, thử lại sau.";
    }
    if (e.status === 422) {
      const detail = (e.body as { detail?: unknown })?.detail;
      return typeof detail === "string" ? detail : "Thông tin chưa hợp lệ.";
    }
    return "Máy chủ bận, thử lại sau.";
  }
  return "Không kết nối được máy chủ.";
}
