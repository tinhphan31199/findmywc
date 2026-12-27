import { NextResponse } from "next/server";
import { isAllowedOrigin } from "@/lib/server/origin";
import { REFRESH_COOKIE, readCookieValue } from "@/lib/server/session";
import {
  applySessionCookies,
  clearSessionCookies,
  problemResponse,
  refreshWithSingleFlight,
} from "@/lib/server/upstream";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return problemResponse(403, "Yêu cầu không hợp lệ", "Nguồn gửi yêu cầu không hợp lệ.");
  }

  const refreshToken = readCookieValue(request.headers.get("cookie"), REFRESH_COOKIE);
  if (!refreshToken) {
    const response = problemResponse(
      401,
      "Phiên đăng nhập đã hết hạn",
      "Vui lòng đăng nhập lại.",
    );
    return clearSessionCookies(response);
  }

  const outcome = await refreshWithSingleFlight(refreshToken);
  if (outcome.kind === "ok") {
    const response = NextResponse.json(outcome.tokens.admin, { status: 200 });
    response.headers.set("cache-control", "no-store");
    return applySessionCookies(response, outcome.tokens);
  }
  if (outcome.kind === "invalid") {
    const response = problemResponse(
      401,
      "Phiên đăng nhập đã hết hạn",
      "Vui lòng đăng nhập lại.",
    );
    return clearSessionCookies(response);
  }
  return problemResponse(
    502,
    "Không thể kết nối máy chủ quản trị",
    "Không thể làm mới phiên đăng nhập. Vui lòng thử lại.",
  );
}
