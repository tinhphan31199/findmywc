import { describe, expect, it } from "vitest";
import { isAllowedOrigin, isMutatingMethod } from "../src/lib/server/origin";

function request(
  method: string,
  url: string,
  origin?: string,
  extraHeaders: Record<string, string> = {},
): { method: string; url: string; headers: Headers } {
  const headers = new Headers(extraHeaders);
  if (origin !== undefined) {
    headers.set("origin", origin);
  }
  return { method, url, headers };
}

describe("isMutatingMethod", () => {
  it("treats only write methods as mutating", () => {
    expect(isMutatingMethod("GET")).toBe(false);
    expect(isMutatingMethod("HEAD")).toBe(false);
    expect(isMutatingMethod("OPTIONS")).toBe(false);
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "post"]) {
      expect(isMutatingMethod(method)).toBe(true);
    }
  });
});

describe("isAllowedOrigin", () => {
  it("allows safe methods without an Origin header", () => {
    expect(isAllowedOrigin(request("GET", "http://localhost:3000/api/admin/toilets"))).toBe(true);
    expect(isAllowedOrigin(request("OPTIONS", "http://localhost:3000/api/admin/toilets"))).toBe(true);
  });

  it("accepts same-origin mutating requests", () => {
    const url = "http://localhost:3000/api/admin/toilets/123";
    expect(isAllowedOrigin(request("POST", url, "http://localhost:3000"))).toBe(true);
    expect(isAllowedOrigin(request("DELETE", url, "http://localhost:3000"))).toBe(true);
  });

  it("rejects cross-origin, opaque, or missing Origin on mutating requests", () => {
    const url = "http://localhost:3000/api/admin/toilets/123";
    expect(isAllowedOrigin(request("POST", url, "https://evil.example"))).toBe(false);
    expect(isAllowedOrigin(request("PATCH", url, "null"))).toBe(false);
    expect(isAllowedOrigin(request("POST", url))).toBe(false);
  });

  it("uses forwarded host and proto when running behind a proxy", () => {
    const url = "http://internal-web:3000/api/admin/auth/login";
    const headers = {
      "x-forwarded-host": "admin.findmywc.vn",
      "x-forwarded-proto": "https",
    };
    expect(request("POST", url, "https://admin.findmywc.vn", headers)).toMatchObject({
      method: "POST",
    });
    expect(isAllowedOrigin(request("POST", url, "https://admin.findmywc.vn", headers))).toBe(true);
    expect(isAllowedOrigin(request("POST", url, "http://admin.findmywc.vn", headers))).toBe(false);
  });
});
