import type {
  Parking,
  ParkingKind,
  ParkingStatus,
  ParkingWritePayload,
} from "./types";

export interface ParkingFilterValues {
  q: string;
  status: ParkingStatus | "";
  kind: ParkingKind | "";
}

export const EMPTY_PARKING_FILTERS: ParkingFilterValues = {
  q: "",
  status: "",
  kind: "",
};

export const PARKING_PAGE_SIZE = 20;

export function buildParkingSearchParams(
  filters: ParkingFilterValues,
  paging?: { page: number; pageSize: number },
): URLSearchParams {
  const params = new URLSearchParams();
  const query = filters.q.trim();
  if (query) {
    params.set("q", query);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.kind) {
    params.set("kind", filters.kind);
  }
  if (paging) {
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params;
}

export function hasActiveParkingFilters(filters: ParkingFilterValues): boolean {
  return Boolean(
    filters.q.trim() || filters.status || filters.kind,
  );
}

export type ParkingBooleanFormValue = "" | "true" | "false";

export interface ParkingFormValues {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  kind: ParkingKind;
  fee: ParkingBooleanFormValue;
  covered: ParkingBooleanFormValue;
  capacity: string;
  source: string;
  sourceId: string;
  status: ParkingStatus;
}

export type ParkingFormField = keyof ParkingFormValues;
export type ParkingFormErrors = Partial<Record<ParkingFormField, string>>;

export const EMPTY_PARKING_FORM: ParkingFormValues = {
  name: "",
  address: "",
  latitude: "",
  longitude: "",
  kind: "mixed",
  fee: "",
  covered: "",
  capacity: "",
  source: "COMMUNITY",
  sourceId: "",
  status: "ACTIVE",
};

const KIND_VALUES: ReadonlySet<string> = new Set<ParkingKind>([
  "motorbike",
  "car",
  "mixed",
]);
const STATUS_VALUES: ReadonlySet<string> = new Set<ParkingStatus>([
  "ACTIVE",
  "HIDDEN",
]);
const INTEGER_PATTERN = /^\d+$/;
const MAX_PARKING_CAPACITY = 100000;

function boolToForm(value: boolean | null | undefined): ParkingBooleanFormValue {
  if (value === true) {
    return "true";
  }
  if (value === false) {
    return "false";
  }
  return "";
}

export function parkingToFormValues(parking: Parking): ParkingFormValues {
  return {
    name: parking.name,
    address: parking.address ?? "",
    latitude: String(parking.latitude),
    longitude: String(parking.longitude),
    kind: parking.kind,
    fee: boolToForm(parking.fee),
    covered: boolToForm(parking.covered),
    capacity: parking.capacity === null ? "" : String(parking.capacity),
    source: parking.source ?? "",
    sourceId: parking.sourceId ?? "",
    status: parking.status,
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

export function validateParkingForm(
  values: ParkingFormValues,
): ParkingFormErrors {
  const errors: ParkingFormErrors = {};

  const name = values.name.trim();
  if (!name) {
    errors.name = "Vui lòng nhập tên bãi đỗ xe.";
  } else if (name.length > 255) {
    errors.name = "Tên bãi đỗ xe tối đa 255 ký tự.";
  }

  if (values.address.trim().length > 2000) {
    errors.address = "Địa chỉ tối đa 2000 ký tự.";
  }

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

  if (!KIND_VALUES.has(values.kind)) {
    errors.kind = "Loại bãi đỗ xe không hợp lệ.";
  }
  if (!STATUS_VALUES.has(values.status)) {
    errors.status = "Trạng thái bãi đỗ xe không hợp lệ.";
  }

  const capacity = values.capacity.trim();
  if (capacity) {
    if (!INTEGER_PATTERN.test(capacity)) {
      errors.capacity = "Sức chứa phải là số nguyên từ 1 đến 100000.";
    } else {
      const parsed = Number(capacity);
      if (
        !Number.isSafeInteger(parsed) ||
        parsed < 1 ||
        parsed > MAX_PARKING_CAPACITY
      ) {
        errors.capacity = "Sức chứa phải là số nguyên từ 1 đến 100000.";
      }
    }
  }

  if (values.source.trim().length > 50) {
    errors.source = "Nguồn tối đa 50 ký tự.";
  }
  if (values.sourceId.trim().length > 255) {
    errors.sourceId = "Mã nguồn tối đa 255 ký tự.";
  }

  return errors;
}

function optionalText(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

function booleanValue(raw: ParkingBooleanFormValue): boolean | null {
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  return null;
}

export function parkingFormToPayload(
  values: ParkingFormValues,
): ParkingWritePayload {
  const capacity = values.capacity.trim();
  return {
    name: values.name.trim(),
    address: optionalText(values.address),
    latitude: Number(values.latitude.trim()),
    longitude: Number(values.longitude.trim()),
    kind: values.kind,
    fee: booleanValue(values.fee),
    covered: booleanValue(values.covered),
    capacity: capacity ? Number(capacity) : null,
    source: optionalText(values.source),
    sourceId: optionalText(values.sourceId),
    status: values.status,
  };
}
