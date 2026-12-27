export const ACCESS_COOKIE = "wc_admin_at";
export const REFRESH_COOKIE = "wc_admin_rt";
export const ACCESS_MAX_AGE = 20 * 60;
export const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;

export type AuthCookieKind = "access" | "refresh";

export interface AuthCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge: number;
}

export function authCookieOptions(kind: AuthCookieKind, secure: boolean): AuthCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge: kind === "access" ? ACCESS_MAX_AGE : REFRESH_MAX_AGE,
  };
}

export function clearAuthCookieOptions(kind: AuthCookieKind, secure: boolean): AuthCookieOptions {
  return {
    ...authCookieOptions(kind, secure),
    maxAge: 0,
  };
}

export function parseJwtExp(token: string | null | undefined): number | null {
  if (!token) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  try {
    const payload = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(payload);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const exp = (parsed as { exp?: unknown }).exp;
    return typeof exp === "number" && Number.isFinite(exp) ? exp : null;
  } catch {
    return null;
  }
}

export function shouldRefreshAccessToken(
  token: string | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  skewSeconds = 30,
): boolean {
  if (!token) {
    return true;
  }
  const exp = parseJwtExp(token);
  if (exp === null) {
    return true;
  }
  return exp - nowSeconds <= skewSeconds;
}

export function readCookieValue(
  cookieHeader: string | null | undefined,
  name: string,
): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) {
      continue;
    }
    if (part.slice(0, separator).trim() !== name) {
      continue;
    }
    const rawValue = part.slice(separator + 1).trim();
    if (rawValue.length === 0) {
      return undefined;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return undefined;
}
