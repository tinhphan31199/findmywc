import type { Gender, ToiletStatus, ToiletType, VerificationStatus } from "./types";

export interface ToiletFilterValues {
  q: string;
  status: ToiletStatus | "";
  verificationStatus: VerificationStatus | "";
  toiletType: ToiletType | "";
  gender: Gender | "";
}

export const EMPTY_TOILET_FILTERS: ToiletFilterValues = {
  q: "",
  status: "",
  verificationStatus: "",
  toiletType: "",
  gender: "",
};

export const TOILET_PAGE_SIZE = 20;

export interface ToiletPaging {
  page: number;
  pageSize: number;
}

export function buildToiletSearchParams(
  filters: ToiletFilterValues,
  paging?: ToiletPaging,
): URLSearchParams {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) {
    params.set("q", q);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.verificationStatus) {
    params.set("verificationStatus", filters.verificationStatus);
  }
  if (filters.toiletType) {
    params.set("toiletType", filters.toiletType);
  }
  if (filters.gender) {
    params.set("gender", filters.gender);
  }
  if (paging) {
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params;
}

export function hasActiveToiletFilters(filters: ToiletFilterValues): boolean {
  return Boolean(
    filters.q.trim() ||
      filters.status ||
      filters.verificationStatus ||
      filters.toiletType ||
      filters.gender,
  );
}
