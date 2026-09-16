import AsyncStorage from "@react-native-async-storage/async-storage";

// Overridable without rebuild: EXPO_PUBLIC_API_URL=http://<lan-ip>:8000/api/v1
export const API_BASE =
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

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
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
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
