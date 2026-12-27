import { NextResponse } from "next/server";
import { isAllowedOrigin } from "@/lib/server/origin";
import { REFRESH_COOKIE, readCookieValue } from "@/lib/server/session";
import {
  clearSessionCookies,
  problemResponse,
  revokeWithUpstream,
} from "@/lib/server/upstream";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return problemResponse(403, "Yêu cầu không hợp lệ", "Nguồn gửi yêu cầu không hợp lệ.");
  }

  const refreshToken = readCookieValue(request.headers.get("cookie"), REFRESH_COOKIE);
  if (refreshToken) {
    await revokeWithUpstream(refreshToken);
  }

  const response = new NextResponse(null, { status: 204 });
  return clearSessionCookies(response);
}
