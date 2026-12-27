import { describe, expect, it } from "vitest";
import {
  ACCESS_COOKIE,
  ACCESS_MAX_AGE,
  REFRESH_COOKIE,
  REFRESH_MAX_AGE,
  authCookieOptions,
  clearAuthCookieOptions,
  parseJwtExp,
  readCookieValue,
  shouldRefreshAccessToken,
} from "../src/lib/server/session";

function makeToken(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

describe("session cookies", () => {
  it("uses the configured cookie names and lifetimes", () => {
    expect(ACCESS_COOKIE).toBe("wc_admin_at");
    expect(REFRESH_COOKIE).toBe("wc_admin_rt");
    expect(ACCESS_MAX_AGE).toBe(20 * 60);
    expect(REFRESH_MAX_AGE).toBe(7 * 24 * 60 * 60);
  });

  it("builds HttpOnly Lax cookie options with secure flag per environment", () => {
    expect(authCookieOptions("access", false)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
      maxAge: ACCESS_MAX_AGE,
    });
    expect(authCookieOptions("refresh", true)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: true,
      maxAge: REFRESH_MAX_AGE,
    });
  });

  it("clears cookies with maxAge 0 and matching flags", () => {
    expect(clearAuthCookieOptions("access", true)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: true,
      maxAge: 0,
    });
    expect(clearAuthCookieOptions("refresh", false)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
      maxAge: 0,
    });
  });
});

describe("JWT expiry parsing", () => {
  it("returns the exp claim from a JWT payload", () => {
    const token = makeToken({ sub: "admin", exp: 1_800_000_000 });
    expect(parseJwtExp(token)).toBe(1_800_000_000);
  });

  it("returns null for malformed tokens or missing numeric exp", () => {
    expect(parseJwtExp(undefined)).toBeNull();
    expect(parseJwtExp("not-a-jwt")).toBeNull();
    expect(parseJwtExp("a.b.c")).toBeNull();
    expect(parseJwtExp(makeToken({ sub: "admin" }))).toBeNull();
    expect(parseJwtExp(makeToken({ exp: "soon" }))).toBeNull();
    expect(parseJwtExp(makeToken({ exp: Number.NaN }))).toBeNull();
  });

  it("refreshes missing, malformed, expired, or near-expiry tokens within 30s", () => {
    const now = 1_800_000_000;
    expect(shouldRefreshAccessToken(undefined, now)).toBe(true);
    expect(shouldRefreshAccessToken("bad", now)).toBe(true);
    expect(shouldRefreshAccessToken(makeToken({ exp: now - 1 }), now)).toBe(true);
    expect(shouldRefreshAccessToken(makeToken({ exp: now + 30 }), now)).toBe(true);
    expect(shouldRefreshAccessToken(makeToken({ exp: now + 31 }), now)).toBe(false);
    expect(shouldRefreshAccessToken(makeToken({ exp: now + 10 }), now, 5)).toBe(false);
  });
});

describe("cookie header parsing", () => {
  it("reads a single cookie from a semicolon-separated header", () => {
    const header = "wc_admin_at=abc.def.ghi; wc_admin_rt=refresh-token; theme=light";
    expect(readCookieValue(header, "wc_admin_at")).toBe("abc.def.ghi");
    expect(readCookieValue(header, "wc_admin_rt")).toBe("refresh-token");
    expect(readCookieValue(header, "theme")).toBe("light");
  });

  it("decodes URI components and handles missing cookies", () => {
    expect(readCookieValue("wc_admin_rt=a%20b%2Bc", "wc_admin_rt")).toBe("a b+c");
    expect(readCookieValue("wc_admin_rt=", "wc_admin_rt")).toBeUndefined();
    expect(readCookieValue(null, "wc_admin_at")).toBeUndefined();
    expect(readCookieValue("other=1", "wc_admin_at")).toBeUndefined();
  });
});
