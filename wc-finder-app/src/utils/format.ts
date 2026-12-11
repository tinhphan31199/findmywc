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

// Tên fallback từ OSM có thể kèm toạ độ thô, vd
// "Nhà vệ sinh công cộng (10.7679, 106.6890)" — bỏ hậu tố khi hiện UI.
const COORD_SUFFIX_RE =
  /\s*\(\s*-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?\s*\)\s*$/;

export function displayPlaceName(name: string | null | undefined): string {
  const cleaned = (name ?? "").replace(COORD_SUFFIX_RE, "").trim();
  return cleaned || "Nhà vệ sinh công cộng";
}

// Bubble khoảng cách dùng chung cho marker và thẻ list: một nguồn nhãn +
// màu cho cả hai bề mặt, không lệch state giữa pin và card.
// Đỏ chỉ dành cho trạng thái đóng cửa; đi bộ xa vẫn là amber (cảnh báo),
// không mượn màu lỗi để tránh hai nghĩa trên cùng một màn hình.
export function distanceBubble(
  walkingMinutes: number,
  distanceMeters: number,
): { label: string; bg: string; fg: string } {
  // Kết quả tìm kiếm có thể ở tỉnh khác: "14304 min" vô nghĩa -> đổi sang km
  // khi đi bộ quá xa (>= 4 giờ hoặc >= 20km). Nearby trong bán kính 5km
  // không bị ảnh hưởng.
  if (walkingMinutes > 240 || distanceMeters >= 20000) {
    const km = Math.max(1, Math.round(distanceMeters / 1000));
    return { label: `${km} km`, bg: colors.amberBg, fg: colors.amber };
  }
  const min = Math.max(1, Math.round(walkingMinutes || distanceMeters / 80));
  const label = `${min} min`;
  if (min <= 3) return { label, bg: colors.chip, fg: colors.primaryDark };
  return { label, bg: colors.amberBg, fg: colors.amber };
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
