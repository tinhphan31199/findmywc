import * as Crypto from "expo-crypto";
import { api, getToken, setToken } from "./api";

// Backend spec section 26: browsing is guest, writes need a token.
// Anonymous device token, upgradeable to Google/Apple later.
export async function ensureToken(): Promise<string> {
  const existing = await getToken();
  if (existing) return existing;
  const deviceId = Crypto.randomUUID();
  const res = await api.post<{ access_token: string }>(
    "/auth/token",
    { device_id: deviceId },
  );
  await setToken(res.access_token);
  return res.access_token;
}
