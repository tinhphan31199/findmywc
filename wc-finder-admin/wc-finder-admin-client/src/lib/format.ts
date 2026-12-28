import type { Role } from "./permissions";

const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh";
const NAIVE_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: VIETNAM_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: VIETNAM_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const numberFormatter = new Intl.NumberFormat("vi-VN");

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Quản trị tối cao",
  ADMIN: "Quản trị viên",
  MODERATOR: "Kiểm duyệt viên",
  VIEWER: "Người xem",
};

export const TOILET_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Đang hoạt động",
  HIDDEN: "Đã ẩn",
};

export const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  UNVERIFIED: "Chưa xác minh",
  COMMUNITY_VERIFIED: "Cộng đồng xác minh",
  ADMIN_VERIFIED: "Quản trị xác minh",
  REPORTED: "Bị báo cáo",
  CLOSED: "Đã đóng cửa",
};

export const PHOTO_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Đang hiển thị",
  HIDDEN: "Đã ẩn",
  DELETED: "Đã xoá",
};

export const REPORT_STATUS_LABELS: Record<string, string> = {
  OPEN: "Chờ xử lý",
  RESOLVED: "Đã xử lý",
  DISMISSED: "Đã bỏ qua",
};

export const REPORT_TYPE_LABELS: Record<string, string> = {
  CLOSED: "Đã đóng cửa",
  WRONG_LOCATION: "Sai vị trí",
  WRONG_INFORMATION: "Sai thông tin",
  NO_TOILET: "Không có nhà vệ sinh",
  DIRTY: "Không sạch sẽ",
  NOT_ACCESSIBLE: "Không tiếp cận được",
  DUPLICATE: "Trùng lặp",
  OTHER: "Khác",
};

export const TOILET_TYPE_LABELS: Record<string, string> = {
  PUBLIC: "Nhà vệ sinh công cộng",
  MALL: "Trung tâm thương mại",
  RESTAURANT: "Nhà hàng",
  CAFE: "Quán cà phê",
  CONVENIENCE_STORE: "Cửa hàng tiện lợi",
  GAS_STATION: "Trạm xăng",
  TRANSPORT: "Bến xe / nhà ga",
  PARK: "Công viên",
  HOSPITAL: "Bệnh viện",
  OTHER: "Khác",
};

export const GENDER_LABELS: Record<string, string> = {
  MALE: "Nam",
  FEMALE: "Nữ",
  UNISEX: "Dùng chung",
};

export const USER_ACTIVITY_LABELS: Record<string, string> = {
  REVIEW: "Đánh giá",
  PHOTO: "Ảnh",
  REPORT: "Báo cáo",
};

export const PARKING_KIND_LABELS: Record<string, string> = {
  motorbike: "Xe máy",
  car: "Ô tô",
  mixed: "Xe máy & ô tô",
};

export const PARKING_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Đang hiển thị",
  HIDDEN: "Đã ẩn",
};

function parseApiDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const normalized = NAIVE_UTC_TIMESTAMP.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : trimmed;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatParts(
  formatter: Intl.DateTimeFormat,
  date: Date,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }
  return values;
}

export function formatDateTime(value: string | null | undefined): string {
  const date = parseApiDate(value);
  if (!date) {
    return "—";
  }
  const parts = formatParts(dateTimeFormatter, date);
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatDate(value: string | null | undefined): string {
  const date = parseApiDate(value);
  if (!date) {
    return "—";
  }
  const parts = formatParts(dateFormatter, date);
  return `${parts.day}/${parts.month}/${parts.year}`;
}

export function formatCoordinate(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return value.toFixed(6);
}

export function formatNumber(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return numberFormatter.format(value);
}

export function shortId(value: string | null | undefined, length = 8): string {
  if (!value) {
    return "—";
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return "—";
  }
  return trimmed.slice(0, Math.max(1, length));
}

function lookup<T extends string>(
  labels: Record<T, string>,
  value: string | null | undefined,
): string {
  if (value === null || value === undefined) {
    return "—";
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return "—";
  }
  return (labels as Record<string, string>)[trimmed] ?? trimmed;
}

export function roleLabel(value: string | null | undefined): string {
  return lookup(ROLE_LABELS, value);
}

export function toiletStatusLabel(value: string | null | undefined): string {
  return lookup(TOILET_STATUS_LABELS, value);
}

export function verificationStatusLabel(value: string | null | undefined): string {
  return lookup(VERIFICATION_STATUS_LABELS, value);
}

export function photoStatusLabel(value: string | null | undefined): string {
  return lookup(PHOTO_STATUS_LABELS, value);
}

export function reportStatusLabel(value: string | null | undefined): string {
  return lookup(REPORT_STATUS_LABELS, value);
}

export function reportTypeLabel(value: string | null | undefined): string {
  return lookup(REPORT_TYPE_LABELS, value);
}

export function toiletTypeLabel(value: string | null | undefined): string {
  return lookup(TOILET_TYPE_LABELS, value);
}

export function genderLabel(value: string | null | undefined): string {
  return lookup(GENDER_LABELS, value);
}

export function parkingKindLabel(value: string | null | undefined): string {
  return lookup(PARKING_KIND_LABELS, value);
}

export function parkingStatusLabel(value: string | null | undefined): string {
  return lookup(PARKING_STATUS_LABELS, value);
}

export function parkingFeeLabel(value: boolean | null | undefined): string {
  if (value === true) {
    return "Có phí";
  }
  if (value === false) {
    return "Miễn phí";
  }
  return "Chưa rõ";
}

export function parkingCoveredLabel(value: boolean | null | undefined): string {
  if (value === true) {
    return "Có mái che";
  }
  if (value === false) {
    return "Không mái che";
  }
  return "Chưa rõ";
}
