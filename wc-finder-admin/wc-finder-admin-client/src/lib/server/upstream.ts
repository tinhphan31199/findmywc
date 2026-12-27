import { NextResponse } from "next/server";
import type { AdminProfile, ApiProblem } from "@/lib/types";
import { serverConfig } from "./config";
import { isAllowedOrigin } from "./origin";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  authCookieOptions,
  clearAuthCookieOptions,
  readCookieValue,
  shouldRefreshAccessToken,
} from "./session";

interface UpstreamAuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  admin: AdminProfile;
}

export type RefreshOutcome =
  | { kind: "ok"; tokens: UpstreamAuthResponse }
  | { kind: "invalid" }
  | { kind: "upstream_error" };

export type LoginOutcome =
  | { ok: true; tokens: UpstreamAuthResponse }
  | { ok: false; response: NextResponse };

type TokenPair = Pick<UpstreamAuthResponse, "accessToken" | "refreshToken">;

const refreshFlights = new Map<string, Promise<RefreshOutcome>>();
const INVALID_REFRESH_STATUSES = new Set([400, 401, 403, 404, 422]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAuthTokens(data: unknown): UpstreamAuthResponse | null {
  if (!isRecord(data)) {
    return null;
  }
  if (typeof data.accessToken !== "string" || typeof data.refreshToken !== "string") {
    return null;
  }
  if (!isRecord(data.admin) || typeof data.admin.id !== "string") {
    return null;
  }
  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresAt: typeof data.expiresAt === "string" ? data.expiresAt : new Date().toISOString(),
    admin: data.admin as unknown as AdminProfile,
  };
}

export function problemResponse(
  status: number,
  title: string,
  detail?: string,
): NextResponse<ApiProblem> {
  const body: ApiProblem = detail ? { title, status, detail } : { title, status };
  const response = NextResponse.json(body, { status });
  response.headers.set("cache-control", "no-store");
  return response;
}

async function relayProblem(upstream: Response, fallbackTitle: string): Promise<NextResponse> {
  let data: unknown = null;
  try {
    data = await upstream.json();
  } catch {
    data = null;
  }
  const status = upstream.status >= 400 && upstream.status <= 599 ? upstream.status : 502;
  let title = fallbackTitle;
  let detail: string | undefined;
  if (isRecord(data)) {
    if (typeof data.title === "string" && data.title.trim()) {
      title = data.title;
    } else if (typeof data.error === "string" && data.error.trim()) {
      title = data.error;
    }
    if (typeof data.detail === "string" && data.detail.trim()) {
      detail = data.detail;
    } else if (typeof data.message === "string" && data.message.trim()) {
      detail = data.message;
    }
  }
  return problemResponse(status, title, detail);
}

export function applySessionCookies(
  response: NextResponse,
  tokens: TokenPair,
  secure: boolean = serverConfig.cookieSecure,
): NextResponse {
  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, authCookieOptions("access", secure));
  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, authCookieOptions("refresh", secure));
  return response;
}

export function clearSessionCookies(
  response: NextResponse,
  secure: boolean = serverConfig.cookieSecure,
): NextResponse {
  response.cookies.set(ACCESS_COOKIE, "", clearAuthCookieOptions("access", secure));
  response.cookies.set(REFRESH_COOKIE, "", clearAuthCookieOptions("refresh", secure));
  return response;
}

export async function loginWithUpstream(
  email: string,
  password: string,
): Promise<LoginOutcome> {
  try {
    const upstream = await fetch(`${serverConfig.adminApiUrl}/api/admin/auth/login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
    if (!upstream.ok) {
      return { ok: false, response: await relayProblem(upstream, "Đăng nhập thất bại") };
    }
    const tokens = parseAuthTokens(await upstream.json().catch(() => null));
    if (!tokens) {
      return {
        ok: false,
        response: problemResponse(
          502,
          "Phản hồi đăng nhập không hợp lệ",
          "Máy chủ quản trị trả về dữ liệu không hợp lệ.",
        ),
      };
    }
    return { ok: true, tokens };
  } catch {
    return {
      ok: false,
      response: problemResponse(
        502,
        "Không thể kết nối máy chủ quản trị",
        "Không thể kết nối máy chủ quản trị. Vui lòng thử lại.",
      ),
    };
  }
}

async function executeRefresh(refreshToken: string): Promise<RefreshOutcome> {
  try {
    const upstream = await fetch(`${serverConfig.adminApiUrl}/api/admin/auth/refresh`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    });
    if (upstream.ok) {
      const tokens = parseAuthTokens(await upstream.json().catch(() => null));
      return tokens ? { kind: "ok", tokens } : { kind: "upstream_error" };
    }
    if (INVALID_REFRESH_STATUSES.has(upstream.status)) {
      return { kind: "invalid" };
    }
    return { kind: "upstream_error" };
  } catch {
    return { kind: "upstream_error" };
  }
}

export function refreshWithSingleFlight(refreshToken: string): Promise<RefreshOutcome> {
  const existing = refreshFlights.get(refreshToken);
  if (existing) {
    return existing;
  }
  const flight = executeRefresh(refreshToken);
  refreshFlights.set(refreshToken, flight);
  void flight.then(() => {
    if (refreshFlights.get(refreshToken) === flight) {
      refreshFlights.delete(refreshToken);
    }
  });
  return flight;
}

export async function revokeWithUpstream(refreshToken: string): Promise<void> {
  try {
    await fetch(`${serverConfig.adminApiUrl}/api/admin/auth/logout`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    });
  } catch {
    return;
  }
}

function buildAdminUpstreamUrl(pathSegments: string[], search: string): string {
  const encodedPath = pathSegments.map((segment) => encodeURIComponent(segment)).join("/");
  return `${serverConfig.adminApiUrl}/api/admin/${encodedPath}${search}`;
}

export async function proxyAdminRequest(
  request: Request,
  pathSegments: string[],
): Promise<NextResponse> {
  if (!isAllowedOrigin(request)) {
    return problemResponse(403, "Yêu cầu không hợp lệ", "Nguồn gửi yêu cầu không hợp lệ.");
  }

  const requestUrl = new URL(request.url);
  const method = request.method.toUpperCase();
  const cookieHeader = request.headers.get("cookie");
  let accessToken = readCookieValue(cookieHeader, ACCESS_COOKIE);
  let refreshToken = readCookieValue(cookieHeader, REFRESH_COOKIE);
  let rotatedTokens: TokenPair | null = null;
  let refreshAttempted = false;

  if (!accessToken || shouldRefreshAccessToken(accessToken)) {
    if (!refreshToken) {
      const response = problemResponse(
        401,
        "Chưa đăng nhập",
        "Vui lòng đăng nhập để tiếp tục.",
      );
      return clearSessionCookies(response);
    }
    refreshAttempted = true;
    const outcome = await refreshWithSingleFlight(refreshToken);
    if (outcome.kind === "invalid") {
      const response = problemResponse(
        401,
        "Phiên đăng nhập đã hết hạn",
        "Vui lòng đăng nhập lại.",
      );
      return clearSessionCookies(response);
    }
    if (outcome.kind === "upstream_error") {
      return problemResponse(
        502,
        "Không thể kết nối máy chủ quản trị",
        "Không thể làm mới phiên đăng nhập. Vui lòng thử lại.",
      );
    }
    accessToken = outcome.tokens.accessToken;
    refreshToken = outcome.tokens.refreshToken;
    rotatedTokens = {
      accessToken: outcome.tokens.accessToken,
      refreshToken: outcome.tokens.refreshToken,
    };
  }

  if (!accessToken) {
    const response = problemResponse(401, "Chưa đăng nhập", "Vui lòng đăng nhập để tiếp tục.");
    return clearSessionCookies(response);
  }

  const hasBody = method !== "GET" && method !== "HEAD";
  const rawBody = hasBody ? await request.arrayBuffer() : null;
  const requestBody = rawBody && rawBody.byteLength > 0 ? rawBody : undefined;

  const callUpstream = (): Promise<Response> => {
    const headers = new Headers();
    headers.set("authorization", `Bearer ${accessToken}`);
    headers.set("accept", request.headers.get("accept") ?? "application/json");
    const contentType = request.headers.get("content-type");
    if (contentType) {
      headers.set("content-type", contentType);
    }
    return fetch(buildAdminUpstreamUrl(pathSegments, requestUrl.search), {
      method,
      headers,
      body: hasBody ? requestBody : undefined,
      cache: "no-store",
      redirect: "manual",
    });
  };

  let upstream: Response;
  try {
    upstream = await callUpstream();
    if (upstream.status === 401 && !refreshAttempted && refreshToken) {
      refreshAttempted = true;
      const outcome = await refreshWithSingleFlight(refreshToken);
      if (outcome.kind === "invalid") {
        const response = problemResponse(
          401,
          "Phiên đăng nhập đã hết hạn",
          "Vui lòng đăng nhập lại.",
        );
        return clearSessionCookies(response);
      }
      if (outcome.kind === "upstream_error") {
        return problemResponse(
          502,
          "Không thể kết nối máy chủ quản trị",
          "Không thể làm mới phiên đăng nhập. Vui lòng thử lại.",
        );
      }
      accessToken = outcome.tokens.accessToken;
      refreshToken = outcome.tokens.refreshToken;
      rotatedTokens = {
        accessToken: outcome.tokens.accessToken,
        refreshToken: outcome.tokens.refreshToken,
      };
      upstream = await callUpstream();
    }
  } catch {
    const failure = problemResponse(
      502,
      "Không thể kết nối máy chủ quản trị",
      "Không thể kết nối máy chủ quản trị. Vui lòng thử lại.",
    );
    return rotatedTokens ? applySessionCookies(failure, rotatedTokens) : failure;
  }

  const responseHeaders = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) {
    responseHeaders.set("content-type", contentType);
  }
  const contentDisposition = upstream.headers.get("content-disposition");
  if (contentDisposition) {
    responseHeaders.set("content-disposition", contentDisposition);
  }
  responseHeaders.set("cache-control", "no-store");

  const emptyBody = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
  const response = new NextResponse(emptyBody ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });

  if (upstream.status === 401) {
    return clearSessionCookies(response);
  }
  if (rotatedTokens) {
    return applySessionCookies(response, rotatedTokens);
  }
  return response;
}
