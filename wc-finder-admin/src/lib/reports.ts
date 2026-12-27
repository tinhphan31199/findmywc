import { shortId } from "./format";
import type {
  Report,
  ReportStatus,
  ReportStatusUpdatePayload,
  ReportType,
} from "./types";

export const REPORT_PAGE_SIZE = 20;
export const REPORT_NOTE_MAX_LENGTH = 2000;

export const REPORT_STATUS_OPTIONS: readonly ReportStatus[] = [
  "OPEN",
  "RESOLVED",
  "DISMISSED",
];

export const REPORT_TYPE_OPTIONS: readonly ReportType[] = [
  "CLOSED",
  "WRONG_LOCATION",
  "WRONG_INFORMATION",
  "NO_TOILET",
  "DIRTY",
  "NOT_ACCESSIBLE",
  "DUPLICATE",
  "OTHER",
];

export interface ReportFilterValues {
  q: string;
  status: ReportStatus | "";
  type: ReportType | "";
  toiletId: string;
}

export const EMPTY_REPORT_FILTERS: ReportFilterValues = {
  q: "",
  status: "",
  type: "",
  toiletId: "",
};

export interface ReportPaging {
  page: number;
  pageSize: number;
}

export function buildReportSearchParams(
  filters: ReportFilterValues,
  paging?: ReportPaging,
): URLSearchParams {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) {
    params.set("q", q);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.type) {
    params.set("type", filters.type);
  }
  const toiletId = filters.toiletId.trim();
  if (toiletId) {
    params.set("toiletId", toiletId);
  }
  if (paging) {
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params;
}

export function hasActiveReportFilters(filters: ReportFilterValues): boolean {
  return Boolean(
    filters.q.trim() ||
      filters.status ||
      filters.type ||
      filters.toiletId.trim(),
  );
}

export function buildReportStatusPayload(
  status: ReportStatus,
  note: string,
): ReportStatusUpdatePayload {
  const trimmed = note.trim();
  return trimmed ? { status, note: trimmed } : { status };
}

export function validateReportNote(note: string): string | null {
  if (note.trim().length > REPORT_NOTE_MAX_LENGTH) {
    return `Ghi chú tối đa ${REPORT_NOTE_MAX_LENGTH} ký tự.`;
  }
  return null;
}

export function reportReporterName(
  report: Pick<Report, "userName" | "userId">,
): string {
  const name = report.userName?.trim();
  return name || `Người dùng #${shortId(report.userId, 8)}`;
}
