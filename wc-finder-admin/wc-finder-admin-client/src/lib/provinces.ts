import type {
  Province,
  ProvinceCreatePayload,
  ProvinceUpdatePayload,
  Ward,
  WardCreatePayload,
  WardUpdatePayload,
} from "./types";

export interface ProvinceFormValues {
  code: string;
  name: string;
  codename: string;
  divisionType: string;
  phoneCode: string;
  latitude: string;
  longitude: string;
}

export interface WardFormValues {
  code: string;
  name: string;
  codename: string;
  divisionType: string;
  latitude: string;
  longitude: string;
}

export type ProvinceFormErrors = Partial<
  Record<keyof ProvinceFormValues, string>
>;

export type WardFormErrors = Partial<Record<keyof WardFormValues, string>>;

export const EMPTY_PROVINCE_FORM: ProvinceFormValues = {
  code: "",
  name: "",
  codename: "",
  divisionType: "",
  phoneCode: "",
  latitude: "",
  longitude: "",
};

export const EMPTY_WARD_FORM: WardFormValues = {
  code: "",
  name: "",
  codename: "",
  divisionType: "",
  latitude: "",
  longitude: "",
};

export interface FormValidationOptions {
  requireCode?: boolean;
}

const INT32_MAX = 2147483647;
const INTEGER_PATTERN = /^\d+$/;
const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

function nullableText(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

function nullableNumber(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : "";
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed || null;
}

function optionalNumber(value: string): number | null {
  const trimmed = value.trim();
  return trimmed ? Number(trimmed) : null;
}

export function provinceToFormValues(province: Province): ProvinceFormValues {
  return {
    code: String(province.code),
    name: nullableText(province.name),
    codename: nullableText(province.codename),
    divisionType: nullableText(province.divisionType),
    phoneCode: nullableNumber(province.phoneCode),
    latitude: nullableNumber(province.latitude),
    longitude: nullableNumber(province.longitude),
  };
}

export function wardToFormValues(ward: Ward): WardFormValues {
  return {
    code: String(ward.code),
    name: nullableText(ward.name),
    codename: nullableText(ward.codename),
    divisionType: nullableText(ward.divisionType),
    latitude: nullableNumber(ward.latitude),
    longitude: nullableNumber(ward.longitude),
  };
}

function validateCode(
  raw: string,
  label: string,
  required: boolean,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required ? `${label} không được để trống.` : null;
  }
  if (!INTEGER_PATTERN.test(trimmed)) {
    return `${label} phải là số nguyên dương.`;
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0 || value > INT32_MAX) {
    return `${label} phải là số nguyên dương.`;
  }
  return null;
}

function validatePhoneCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (!INTEGER_PATTERN.test(trimmed)) {
    return "Mã điện thoại không hợp lệ.";
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > INT32_MAX) {
    return "Mã điện thoại không hợp lệ.";
  }
  return null;
}

function validateCoordinate(
  raw: string,
  min: number,
  max: number,
  message: string,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (!NUMBER_PATTERN.test(trimmed)) {
    return message;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) {
    return message;
  }
  return null;
}

function validateText(
  raw: string,
  label: string,
  maxLength: number,
  required: boolean,
): string | null {
  const trimmed = raw.trim();
  if (required && !trimmed) {
    return `${label} không được để trống.`;
  }
  if (trimmed.length > maxLength) {
    return `${label} tối đa ${maxLength} ký tự.`;
  }
  return null;
}

export function validateProvinceForm(
  values: ProvinceFormValues,
  options: FormValidationOptions = {},
): ProvinceFormErrors {
  const errors: ProvinceFormErrors = {};
  const requireCode = options.requireCode ?? true;

  const codeError = validateCode(
    values.code,
    "Mã tỉnh/thành",
    requireCode,
  );
  if (codeError) errors.code = codeError;

  const nameError = validateText(
    values.name,
    "Tên tỉnh/thành",
    255,
    true,
  );
  if (nameError) errors.name = nameError;

  const codenameError = validateText(values.codename, "Codename", 255, false);
  if (codenameError) errors.codename = codenameError;

  const divisionError = validateText(
    values.divisionType,
    "Loại đơn vị hành chính",
    100,
    false,
  );
  if (divisionError) errors.divisionType = divisionError;

  const phoneError = validatePhoneCode(values.phoneCode);
  if (phoneError) errors.phoneCode = phoneError;

  const latitudeError = validateCoordinate(
    values.latitude,
    -90,
    90,
    "Vĩ độ phải trong khoảng -90 đến 90.",
  );
  if (latitudeError) errors.latitude = latitudeError;

  const longitudeError = validateCoordinate(
    values.longitude,
    -180,
    180,
    "Kinh độ phải trong khoảng -180 đến 180.",
  );
  if (longitudeError) errors.longitude = longitudeError;

  return errors;
}

export function validateWardForm(
  values: WardFormValues,
  options: FormValidationOptions = {},
): WardFormErrors {
  const errors: WardFormErrors = {};
  const requireCode = options.requireCode ?? true;

  const codeError = validateCode(values.code, "Mã phường/xã", requireCode);
  if (codeError) errors.code = codeError;

  const nameError = validateText(values.name, "Tên phường/xã", 255, true);
  if (nameError) errors.name = nameError;

  const codenameError = validateText(values.codename, "Codename", 255, false);
  if (codenameError) errors.codename = codenameError;

  const divisionError = validateText(
    values.divisionType,
    "Loại đơn vị hành chính",
    100,
    false,
  );
  if (divisionError) errors.divisionType = divisionError;

  const latitudeError = validateCoordinate(
    values.latitude,
    -90,
    90,
    "Vĩ độ phải trong khoảng -90 đến 90.",
  );
  if (latitudeError) errors.latitude = latitudeError;

  const longitudeError = validateCoordinate(
    values.longitude,
    -180,
    180,
    "Kinh độ phải trong khoảng -180 đến 180.",
  );
  if (longitudeError) errors.longitude = longitudeError;

  return errors;
}

export function buildProvinceCreatePayload(
  values: ProvinceFormValues,
): ProvinceCreatePayload {
  return {
    code: Number(values.code.trim()),
    name: values.name.trim(),
    codename: blankToNull(values.codename),
    divisionType: blankToNull(values.divisionType),
    phoneCode: optionalNumber(values.phoneCode),
    latitude: optionalNumber(values.latitude),
    longitude: optionalNumber(values.longitude),
  };
}

export function buildProvinceUpdatePayload(
  values: ProvinceFormValues,
): ProvinceUpdatePayload {
  return {
    name: values.name.trim(),
    codename: blankToNull(values.codename),
    divisionType: blankToNull(values.divisionType),
    phoneCode: optionalNumber(values.phoneCode),
    latitude: optionalNumber(values.latitude),
    longitude: optionalNumber(values.longitude),
  };
}

export function buildWardCreatePayload(
  values: WardFormValues,
): WardCreatePayload {
  return {
    code: Number(values.code.trim()),
    name: values.name.trim(),
    codename: blankToNull(values.codename),
    divisionType: blankToNull(values.divisionType),
    latitude: optionalNumber(values.latitude),
    longitude: optionalNumber(values.longitude),
  };
}

export function buildWardUpdatePayload(
  values: WardFormValues,
): WardUpdatePayload {
  return {
    name: values.name.trim(),
    codename: blankToNull(values.codename),
    divisionType: blankToNull(values.divisionType),
    latitude: optionalNumber(values.latitude),
    longitude: optionalNumber(values.longitude),
  };
}

export function buildProvinceSearchParams(q: string): URLSearchParams {
  const params = new URLSearchParams();
  const trimmed = q.trim();
  if (trimmed) {
    params.set("q", trimmed);
  }
  return params;
}

export function buildWardSearchParams(q: string): URLSearchParams {
  const params = new URLSearchParams();
  const trimmed = q.trim();
  if (trimmed) {
    params.set("q", trimmed);
  }
  return params;
}
