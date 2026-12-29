import type {
  Gender,
  ToiletDetail,
  ToiletStatus,
  ToiletType,
  ToiletWritePayload,
  VerificationStatus,
} from "./types";

export type BooleanFormValue = "" | "true" | "false";

export interface ToiletFormValues {
  name: string;
  address: string;
  ward: string;
  landmarks: string;
  latitude: string;
  longitude: string;
  content: string;
  toiletType: ToiletType | "";
  gender: Gender | "";
  isFree: BooleanFormValue;
  isOpen24h: BooleanFormValue;
  openingHours: string;
  openingTime: string;
  closingTime: string;
  wheelchair: BooleanFormValue;
  babyChanging: BooleanFormValue;
  bidet: BooleanFormValue;
  shower: BooleanFormValue;
  hasParking: BooleanFormValue;
  source: string;
  sourceId: string;
  status: ToiletStatus;
  verificationStatus: VerificationStatus;
  rating: string;
  cleanlinessScore: string;
  reviewCount: string;
}

export type ToiletFormField = keyof ToiletFormValues;
export type ToiletFormErrors = Partial<Record<ToiletFormField, string>>;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const INTEGER_PATTERN = /^\d+$/;

const TOILET_TYPE_VALUES: ReadonlySet<string> = new Set<ToiletType>([
  "PUBLIC",
  "MALL",
  "RESTAURANT",
  "CAFE",
  "CONVENIENCE_STORE",
  "GAS_STATION",
  "TRANSPORT",
  "PARK",
  "HOSPITAL",
  "OTHER",
]);
const GENDER_VALUES: ReadonlySet<string> = new Set<Gender>([
  "MALE",
  "FEMALE",
  "UNISEX",
]);
const STATUS_VALUES: ReadonlySet<string> = new Set<ToiletStatus>([
  "ACTIVE",
  "HIDDEN",
]);
const VERIFICATION_VALUES: ReadonlySet<string> = new Set<VerificationStatus>([
  "UNVERIFIED",
  "COMMUNITY_VERIFIED",
  "ADMIN_VERIFIED",
  "REPORTED",
  "CLOSED",
]);

export function createEmptyToiletFormValues(): ToiletFormValues {
  return {
    name: "",
    address: "",
    ward: "",
    landmarks: "",
    latitude: "",
    longitude: "",
    content: "",
    toiletType: "",
    gender: "",
    isFree: "",
    isOpen24h: "",
    openingHours: "",
    openingTime: "",
    closingTime: "",
    wheelchair: "",
    babyChanging: "",
    bidet: "",
    shower: "",
    hasParking: "",
    source: "COMMUNITY",
    sourceId: "",
    status: "ACTIVE",
    verificationStatus: "UNVERIFIED",
    rating: "",
    cleanlinessScore: "",
    reviewCount: "0",
  };
}

function boolToForm(value: boolean | null | undefined): BooleanFormValue {
  if (value === true) {
    return "true";
  }
  if (value === false) {
    return "false";
  }
  return "";
}

function numberToForm(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

export function toiletFormValuesFromDetail(detail: ToiletDetail): ToiletFormValues {
  return {
    name: detail.name ?? "",
    address: detail.address ?? "",
    ward: detail.ward ?? "",
    landmarks: detail.landmarks ?? "",
    latitude: String(detail.latitude),
    longitude: String(detail.longitude),
    content: detail.content ?? "",
    toiletType: detail.toiletType ?? "",
    gender: detail.gender ?? "",
    isFree: boolToForm(detail.isFree),
    isOpen24h: boolToForm(detail.isOpen24h),
    openingHours: detail.openingHours ?? "",
    openingTime: detail.openingTime ?? "",
    closingTime: detail.closingTime ?? "",
    wheelchair: boolToForm(detail.wheelchair),
    babyChanging: boolToForm(detail.babyChanging),
    bidet: boolToForm(detail.bidet),
    shower: boolToForm(detail.shower),
    hasParking: boolToForm(detail.hasParking),
    source: detail.source ?? "",
    sourceId: detail.sourceId ?? "",
    status: detail.status,
    verificationStatus: detail.verificationStatus,
    rating: numberToForm(detail.rating),
    cleanlinessScore: numberToForm(detail.cleanlinessScore),
    reviewCount: String(detail.reviewCount ?? 0),
  };
}

function validateCoordinate(
  raw: string,
  requiredMessage: string,
  rangeMessage: string,
  min: number,
  max: number,
): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return requiredMessage;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) {
    return rangeMessage;
  }
  return undefined;
}

function validateScore(raw: string, label: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return `${label} không hợp lệ.`;
  }
  if (value < 0 || value > 5) {
    return `${label} phải từ 0 đến 5.`;
  }
  return undefined;
}

function validateOptionalTime(raw: string, label: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  if (!TIME_PATTERN.test(trimmed)) {
    return `${label} phải theo định dạng HH:MM.`;
  }
  return undefined;
}

export function validateToiletForm(values: ToiletFormValues): ToiletFormErrors {
  const errors: ToiletFormErrors = {};

  const latitudeError = validateCoordinate(
    values.latitude,
    "Vui lòng nhập vĩ độ.",
    "Vĩ độ không hợp lệ (khoảng -90..90).",
    -90,
    90,
  );
  if (latitudeError) {
    errors.latitude = latitudeError;
  }

  const longitudeError = validateCoordinate(
    values.longitude,
    "Vui lòng nhập kinh độ.",
    "Kinh độ không hợp lệ (khoảng -180..180).",
    -180,
    180,
  );
  if (longitudeError) {
    errors.longitude = longitudeError;
  }

  if (values.name.trim().length > 255) {
    errors.name = "Tên WC tối đa 255 ký tự.";
  }
  if (values.address.trim().length > 2000) {
    errors.address = "Địa chỉ tối đa 2000 ký tự.";
  }
  if (values.ward.trim().length > 255) {
    errors.ward = "Phường / xã tối đa 255 ký tự.";
  }
  if (values.landmarks.trim().length > 2000) {
    errors.landmarks = "Địa danh nổi tiếng tối đa 2000 ký tự.";
  }
  if (values.content.trim().length > 5000) {
    errors.content = "Mô tả tối đa 5000 ký tự.";
  }
  if (values.openingHours.trim().length > 100) {
    errors.openingHours = "Giờ mở cửa tối đa 100 ký tự.";
  }
  if (values.source.trim().length > 50) {
    errors.source = "Nguồn tối đa 50 ký tự.";
  }
  if (values.sourceId.trim().length > 255) {
    errors.sourceId = "Mã nguồn tối đa 255 ký tự.";
  }

  if (values.toiletType && !TOILET_TYPE_VALUES.has(values.toiletType)) {
    errors.toiletType = "Loại WC không hợp lệ.";
  }
  if (values.gender && !GENDER_VALUES.has(values.gender)) {
    errors.gender = "Giới tính không hợp lệ.";
  }
  if (!STATUS_VALUES.has(values.status)) {
    errors.status = "Trạng thái WC không hợp lệ.";
  }
  if (!VERIFICATION_VALUES.has(values.verificationStatus)) {
    errors.verificationStatus = "Trạng thái kiểm duyệt không hợp lệ.";
  }

  const openingTimeError = validateOptionalTime(
    values.openingTime,
    "Giờ mở cửa",
  );
  if (openingTimeError) {
    errors.openingTime = openingTimeError;
  }
  const closingTimeError = validateOptionalTime(
    values.closingTime,
    "Giờ đóng cửa",
  );
  if (closingTimeError) {
    errors.closingTime = closingTimeError;
  }

  const ratingError = validateScore(values.rating, "Điểm đánh giá");
  if (ratingError) {
    errors.rating = ratingError;
  }
  const cleanlinessError = validateScore(
    values.cleanlinessScore,
    "Điểm sạch sẽ",
  );
  if (cleanlinessError) {
    errors.cleanlinessScore = cleanlinessError;
  }

  const reviewCount = values.reviewCount.trim();
  if (!reviewCount || !INTEGER_PATTERN.test(reviewCount)) {
    errors.reviewCount = "Số lượng đánh giá phải là số nguyên không âm.";
  } else if (!Number.isSafeInteger(Number(reviewCount))) {
    errors.reviewCount = "Số lượng đánh giá quá lớn.";
  }

  return errors;
}

function optionalText(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

function optionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  return trimmed ? Number(trimmed) : null;
}

function booleanValue(raw: BooleanFormValue): boolean | null {
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  return null;
}

export function toiletFormToPayload(values: ToiletFormValues): ToiletWritePayload {
  const reviewCount = values.reviewCount.trim();
  return {
    name: optionalText(values.name),
    address: optionalText(values.address),
    ward: optionalText(values.ward),
    landmarks: optionalText(values.landmarks),
    latitude: Number(values.latitude.trim()),
    longitude: Number(values.longitude.trim()),
    content: optionalText(values.content),
    toiletType: values.toiletType || null,
    gender: values.gender || null,
    isFree: booleanValue(values.isFree),
    isOpen24h: booleanValue(values.isOpen24h),
    openingHours: optionalText(values.openingHours),
    openingTime: optionalText(values.openingTime),
    closingTime: optionalText(values.closingTime),
    wheelchair: booleanValue(values.wheelchair),
    babyChanging: booleanValue(values.babyChanging),
    bidet: booleanValue(values.bidet),
    shower: booleanValue(values.shower),
    hasParking: booleanValue(values.hasParking),
    source: optionalText(values.source),
    sourceId: optionalText(values.sourceId),
    status: values.status || null,
    verificationStatus: values.verificationStatus || null,
    rating: optionalNumber(values.rating),
    cleanlinessScore: optionalNumber(values.cleanlinessScore),
    reviewCount: reviewCount ? Number(reviewCount) : null,
  };
}
