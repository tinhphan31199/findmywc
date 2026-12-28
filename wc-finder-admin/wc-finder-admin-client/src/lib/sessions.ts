import { shortId } from "./format";
import type { UserSession } from "./types";

export const SESSION_PAGE_SIZE = 20;

export interface SessionPaging {
  page: number;
  pageSize: number;
}

export function buildSessionSearchParams(
  q: string,
  paging?: SessionPaging,
): URLSearchParams {
  const params = new URLSearchParams();
  const trimmed = q.trim();
  if (trimmed) {
    params.set("q", trimmed);
  }
  if (paging) {
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params;
}

export function sessionUserDisplayName(
  session: Pick<UserSession, "userId" | "email" | "userName">,
): string {
  const name = session.userName?.trim();
  if (name) {
    return name;
  }
  const email = session.email.trim();
  if (email) {
    return email;
  }
  return `Người dùng #${shortId(session.userId, 8)}`;
}

const PLATFORM_LABELS: Record<string, string> = {
  android: "Android",
  ios: "iOS",
  web: "Web",
};

export function sessionPlatformLabel(value: string | null | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    return "Không rõ";
  }
  return PLATFORM_LABELS[trimmed.toLowerCase()] ?? trimmed;
}

export function sessionPresenceLabel(inApp: boolean): string {
  return inApp ? "Trong app" : "Đã thoát app";
}

export function sessionDeviceLabel(
  session: Pick<UserSession, "deviceName" | "deviceId" | "platform">,
): string {
  const name = session.deviceName?.trim();
  if (name) {
    return name;
  }
  const deviceId = session.deviceId?.trim();
  if (deviceId) {
    return `Thiết bị #${shortId(deviceId, 8)}`;
  }
  return sessionPlatformLabel(session.platform);
}
