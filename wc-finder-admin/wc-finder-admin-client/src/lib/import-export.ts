import { buildToiletSearchParams } from "./toilets";
import type { ToiletFilterValues } from "./toilets";
import type { ImportResult } from "./types";

export const IMPORT_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 10000;

export const IMPORT_COLUMNS = [
  "id",
  "name",
  "latitude",
  "longitude",
  "address",
  "ward",
  "landmarks",
  "content",
  "toilet_type",
  "gender",
  "is_free",
  "is_open_24h",
  "opening_hours",
  "opening_time",
  "closing_time",
  "wheelchair",
  "baby_changing",
  "bidet",
  "shower",
  "has_parking",
  "source",
  "source_id",
  "status",
  "verification_status",
  "rating",
  "cleanliness_score",
  "review_count",
] as const;

export interface ImportFileCandidate {
  name: string;
  size: number;
}

export function validateImportFile(file: ImportFileCandidate): string | null {
  if (file.size <= 0) {
    return "Tệp CSV rỗng.";
  }
  if (file.size > IMPORT_MAX_FILE_SIZE_BYTES) {
    return "Tệp CSV tối đa 5MB.";
  }
  return null;
}

export function buildExportPath(filters: ToiletFilterValues): string {
  const query = buildToiletSearchParams(filters).toString();
  return query
    ? `/api/admin/toilets/export?${query}`
    : "/api/admin/toilets/export";
}

export function buildImportPath(dryRun: boolean): string {
  return `/api/admin/toilets/import?dryRun=${dryRun ? "true" : "false"}`;
}

export function buildOpenSearchSyncPath(): string {
  return "/api/admin/toilets/reindex";
}

export function canApplyImport(result: ImportResult): boolean {
  return (
    result.errors.length === 0 &&
    result.totalRows > 0 &&
    result.creates + result.updates > 0
  );
}

function formatDecimal(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return rounded.toFixed(1).replace(".", ",");
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kib = bytes / 1024;
  if (kib < 1024) {
    return `${formatDecimal(kib)} KB`;
  }
  return `${formatDecimal(kib / 1024)} MB`;
}
