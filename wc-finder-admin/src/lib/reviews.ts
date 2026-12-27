import { shortId } from "./format";
import type { Review } from "./types";

export const REVIEW_PAGE_SIZE = 20;

export const REVIEW_RATING_OPTIONS = ["5", "4", "3", "2", "1"] as const;

export type ReviewRatingFilter = "" | (typeof REVIEW_RATING_OPTIONS)[number];

export interface ReviewFilterValues {
  q: string;
  rating: ReviewRatingFilter;
  toiletId: string;
}

export const EMPTY_REVIEW_FILTERS: ReviewFilterValues = {
  q: "",
  rating: "",
  toiletId: "",
};

export interface ReviewPaging {
  page: number;
  pageSize: number;
}

export function buildReviewSearchParams(
  filters: ReviewFilterValues,
  paging?: ReviewPaging,
): URLSearchParams {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) {
    params.set("q", q);
  }
  if (filters.rating) {
    params.set("rating", filters.rating);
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

export function hasActiveReviewFilters(filters: ReviewFilterValues): boolean {
  return Boolean(filters.q.trim() || filters.rating || filters.toiletId.trim());
}

export function reviewAuthorName(
  review: Pick<Review, "userName" | "userId">,
): string {
  const name = review.userName?.trim();
  return name || `Người dùng #${shortId(review.userId, 8)}`;
}
