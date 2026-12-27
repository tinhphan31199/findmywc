import { NextResponse } from "next/server";
import { isAllowedOrigin } from "@/lib/server/origin";
import {
  applySessionCookies,
  loginWithUpstream,
  problemResponse,
} from "@/lib/server/upstream";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return problemResponse(403, "Yêu cầu không hợp lệ", "Nguồn gửi yêu cầu không hợp lệ.");
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return problemResponse(400, "Dữ liệu không hợp lệ", "Vui lòng gửi email và mật khẩu hợp lệ.");
  }

  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return problemResponse(400, "Dữ liệu không hợp lệ", "Vui lòng gửi email và mật khẩu hợp lệ.");
  }

  const { email, password } = payload as { email?: unknown; password?: unknown };
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    email.trim().length === 0 ||
    password.length === 0
  ) {
    return problemResponse(400, "Thiếu thông tin đăng nhập", "Vui lòng nhập email và mật khẩu.");
  }

  const outcome = await loginWithUpstream(email.trim(), password);
  if (!outcome.ok) {
    return outcome.response;
  }

  const response = NextResponse.json(outcome.tokens.admin, { status: 200 });
  response.headers.set("cache-control", "no-store");
  return applySessionCookies(response, outcome.tokens);
}
