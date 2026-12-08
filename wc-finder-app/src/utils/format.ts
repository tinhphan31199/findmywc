import { colors } from "../theme";
import { useSettings } from "../stores/settings";
import type { VerificationStatus } from "../types";

export function formatDistance(meters: number): string {
  const unit = useSettings.getState().distanceUnit;
  if (unit === "m") return `${Math.round(meters)}m`;
  if (unit === "km") return `${(meters / 1000).toFixed(1)}km`;
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

export function formatWalking(minutes: number): string {
  if (minutes < 1) return "Chưa tới 1 phút";
  return `${Math.round(minutes)} phút`;
}

// Bubble khoảng cách dùng chung cho marker và thẻ list: một nguồn nhãn +
// màu cho cả hai bề mặt, không lệch state giữa pin và card.
export function distanceBubble(
  walkingMinutes: number,
  distanceMeters: number,
): { label: string; bg: string; fg: string } {
  const min = Math.max(1, Math.round(walkingMinutes || distanceMeters / 80));
  const label = `${min} min`;
  if (min <= 3) return { label, bg: colors.chip, fg: colors.primaryDark };
  if (min <= 8) return { label, bg: colors.amberBg, fg: colors.amber };
  return { label, bg: colors.roseBg, fg: colors.error };
}

export function statusColor(t: {
  open_now: boolean | null;
  verification_status: VerificationStatus;
}): string {
  // Mirrors spec section 17. Real semantic state, one color per marker.
  if (t.verification_status === "CLOSED") return colors.closed;
  if (t.verification_status === "REPORTED") return colors.reported;
  if (t.open_now === true) return colors.open;
  return colors.unknown;
}

export function openLabel(open_now: boolean | null): string {
  if (open_now === true) return "Đang mở";
  if (open_now === false) return "Đã đóng";
  return "Chưa rõ giờ mở";
}

export function verificationLabel(status: VerificationStatus): string {
  switch (status) {
    case "ADMIN_VERIFIED":
      return "Đã xác minh";
    case "COMMUNITY_VERIFIED":
      return "Cộng đồng xác minh";
    case "REPORTED":
      return "Bị báo lỗi";
    case "CLOSED":
      return "Đã đóng";
    default:
      return "Chưa xác minh";
  }
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  const diffMin = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return "vừa xong";
  if (diffMin < 60) return `${Math.floor(diffMin)} phút trước`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return `${Math.floor(hours / 24)} ngày trước`;
}
