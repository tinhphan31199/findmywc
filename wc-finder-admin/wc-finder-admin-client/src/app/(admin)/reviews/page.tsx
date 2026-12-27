"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import ReviewPhotoStrip from "@/components/ReviewPhotoStrip";
import Skeleton from "@/components/Skeleton";
import { useToast } from "@/components/ToastProvider";
import {
  IconChevronLeft,
  IconChevronRight,
  IconLock,
  IconRefresh,
  IconSearch,
  IconStar,
  IconTrash,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  shortId,
} from "@/lib/format";
import {
  EMPTY_REVIEW_FILTERS,
  REVIEW_PAGE_SIZE,
  REVIEW_RATING_OPTIONS,
  buildReviewSearchParams,
  hasActiveReviewFilters,
  reviewAuthorName,
} from "@/lib/reviews";
import type {
  ReviewFilterValues,
  ReviewRatingFilter,
} from "@/lib/reviews";
import type { PagedResult, Review } from "@/lib/types";

export default function ReviewsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [filters, setFilters] = useState<ReviewFilterValues>(
    EMPTY_REVIEW_FILTERS,
  );
  const [queryDraft, setQueryDraft] = useState("");
  const [page, setPage] = useState(1);
  const [reviewToDelete, setReviewToDelete] = useState<Review | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canRead = can("reviews.read");
  const canDelete = can("reviews.delete");
  const canViewUsers = can("users.read");
  const activeFilters = hasActiveReviewFilters(filters);

  const queryString = buildReviewSearchParams(filters, {
    page,
    pageSize: REVIEW_PAGE_SIZE,
  }).toString();
  const query = useQuery({
    queryKey: ["reviews", queryString],
    queryFn: () =>
      adminFetch<PagedResult<Review>>(`/api/admin/reviews?${queryString}`),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });

  function applyFilter<K extends keyof ReviewFilterValues>(
    key: K,
    value: ReviewFilterValues[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters((current) => ({ ...current, q: queryDraft }));
    setPage(1);
  }

  function handleResetFilters() {
    setQueryDraft("");
    setFilters(EMPTY_REVIEW_FILTERS);
    setPage(1);
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }

  function openDeleteDialog(review: Review) {
    setDeleteError(null);
    setReviewToDelete(review);
  }

  function closeDeleteDialog() {
    if (deleting) {
      return;
    }
    setReviewToDelete(null);
    setDeleteError(null);
  }

  async function handleDeleteReview() {
    if (!reviewToDelete || deleting) {
      return;
    }
    const target = reviewToDelete;
    setDeleting(true);
    setDeleteError(null);
    try {
      await adminFetch<void>(
        `/api/admin/reviews/${encodeURIComponent(target.id)}`,
        { method: "DELETE" },
      );
      setReviewToDelete(null);
      setDeleteError(null);
      toast("Đã xoá đánh giá.", "success");
      void queryClient.invalidateQueries({ queryKey: ["reviews"] });
      void queryClient.invalidateQueries({ queryKey: ["toilets"] });
      void queryClient.invalidateQueries({
        queryKey: ["toilet", target.toiletId],
      });
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({
        queryKey: ["user", target.userId],
      });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (cause) {
      setDeleteError(
        errorMessage(cause, "Không thể xoá đánh giá. Vui lòng thử lại."),
      );
    } finally {
      setDeleting(false);
    }
  }

  if (!canRead) {
    return (
      <div>
        <PageHeader
          kicker="WC Finder · Cộng đồng"
          title="Đánh giá"
          description="Kiểm tra và gỡ các đánh giá vi phạm; điểm trung bình WC sẽ được tính lại tự động."
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền xem đánh giá"
          description="Vai trò của bạn không bao gồm quyền truy cập danh sách đánh giá cộng đồng."
          action={
            <Link href="/dashboard" className="btn btn-secondary btn-sm">
              Về bảng điều khiển
            </Link>
          }
        />
      </div>
    );
  }

  const isRefreshing = query.isFetching && !query.isLoading;
  const data = query.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE));

  return (
    <div>
      <PageHeader
        kicker="WC Finder · Cộng đồng"
        title="Đánh giá"
        description="Kiểm tra và gỡ các đánh giá vi phạm. Điểm trung bình, điểm sạch sẽ và trạng thái xác minh của WC sẽ được tính lại tự động sau khi xoá."
        actions={
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <IconRefresh className={isRefreshing ? "animate-spin" : undefined} />
            {isRefreshing ? "Đang làm mới…" : "Làm mới"}
          </button>
        }
      />

      <div className="sticky top-16 z-20 -mx-4 mt-5 bg-paper/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <form
          onSubmit={handleSearchSubmit}
          noValidate
          className="panel p-3"
          role="search"
          aria-label="Bộ lọc danh sách đánh giá"
        >
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1.8fr)_minmax(10rem,1fr)_auto]">
            <div className="relative sm:col-span-2 xl:col-span-1">
              <label htmlFor="review-search" className="sr-only">
                Tìm kiếm đánh giá theo WC, nội dung hoặc người viết
              </label>
              <IconSearch
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="review-search"
                type="search"
                className="input pl-9"
                placeholder="Tên WC, địa chỉ, nội dung, người viết…"
                value={queryDraft}
                onChange={(event) => {
                  const next = event.target.value;
                  setQueryDraft(next);
                  if (!next.trim() && filters.q) {
                    applyFilter("q", "");
                  }
                }}
                autoComplete="off"
              />
            </div>

            <select
              aria-label="Lọc theo số sao"
              className="select"
              value={filters.rating}
              onChange={(event) =>
                applyFilter("rating", event.target.value as ReviewRatingFilter)
              }
            >
              <option value="">Mọi mức sao</option>
              {REVIEW_RATING_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value} sao
                </option>
              ))}
            </select>

            <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-1">
              <button
                type="submit"
                className="btn btn-secondary btn-sm flex-1 xl:flex-none"
              >
                <IconSearch />
                Tìm
              </button>
              {activeFilters ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm flex-1 xl:flex-none"
                  onClick={handleResetFilters}
                >
                  Xoá lọc
                </button>
              ) : null}
            </div>
          </div>
        </form>
      </div>

      <section className="panel mt-3 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="panel-title text-base">Danh sách đánh giá</h2>
            {data ? (
              <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                {formatNumber(data.total)} đánh giá
              </span>
            ) : null}
          </div>
          {activeFilters ? (
            <span className="text-xs text-muted">Đang áp dụng bộ lọc</span>
          ) : null}
        </div>

        {query.isLoading ? (
          <ReviewsTableSkeleton showActions={canDelete} />
        ) : null}

        {query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải danh sách đánh giá"
              message={errorMessage(
                query.error,
                "Không thể tải danh sách đánh giá. Vui lòng thử lại.",
              )}
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : null}

        {data && !query.isError ? (
          data.items.length === 0 ? (
            <div className="p-4">
              {activeFilters ? (
                <EmptyState
                  icon={<IconSearch className="h-5 w-5" />}
                  title="Không tìm thấy đánh giá phù hợp"
                  description="Không có đánh giá nào khớp bộ lọc hiện tại. Thử nới lỏng hoặc xoá bộ lọc để xem thêm."
                  action={
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleResetFilters}
                    >
                      <IconRefresh />
                      Xoá bộ lọc
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<IconStar className="h-5 w-5" />}
                  title="Chưa có đánh giá nào"
                  description="Khi người dùng gửi đánh giá trong ứng dụng, nội dung sẽ xuất hiện tại đây để kiểm duyệt."
                />
              )}
            </div>
          ) : (
            <>
              <div
                className={`table-scroll transition-opacity ${
                  query.isFetching && !query.isLoading ? "opacity-60" : ""
                }`}
                aria-busy={query.isFetching || undefined}
              >
                <table
                  className={`data-table ${
                    canDelete ? "min-w-[66rem]" : "min-w-[58rem]"
                  }`}
                >
                  <thead>
                    <tr>
                      <th>Đánh giá</th>
                      <th>Nội dung</th>
                      <th>WC</th>
                      <th>Người viết</th>
                      <th>Thời gian</th>
                      {canDelete ? <th className="text-right">Thao tác</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((review) => {
                      const author = reviewAuthorName(review);
                      const toiletName =
                        review.toiletName?.trim() ||
                        `WC #${shortId(review.toiletId, 8)}`;
                      return (
                        <tr key={review.id}>
                          <td>
                            <div className="min-w-[7.5rem]">
                              <p className="inline-flex items-center gap-1 font-mono text-sm font-semibold text-ink">
                                <IconStar className="h-4 w-4 text-amber" />
                                {review.rating.toFixed(1)}
                              </p>
                              {review.cleanliness !== null ? (
                                <p className="mt-1 text-[0.68rem] whitespace-nowrap text-muted">
                                  Sạch sẽ{" "}
                                  <span className="font-mono font-semibold text-ink-soft">
                                    {review.cleanliness.toFixed(1)}
                                  </span>
                                </p>
                              ) : null}
                              <p className="mono-code mt-1 text-[0.64rem] text-muted">
                                #{shortId(review.id, 8)}
                              </p>
                            </div>
                          </td>
                          <td>
                            <p
                              className="line-clamp-3 max-w-[20rem] text-xs leading-relaxed text-ink-soft"
                              title={review.comment ?? undefined}
                            >
                              {review.comment?.trim() || "Không có nhận xét"}
                            </p>
                            <ReviewPhotoStrip
                              photos={review.photos ?? []}
                              className="mt-2 max-w-[20rem]"
                            />
                          </td>
                          <td>
                            <div className="min-w-[12rem] max-w-[18rem]">
                              <Link
                                href={`/toilets/${review.toiletId}`}
                                className="font-display text-[0.98rem] leading-snug font-semibold text-ink hover:text-brand-700"
                              >
                                {toiletName}
                              </Link>
                              <p className="mono-code mt-1 text-[0.64rem] text-muted">
                                #{shortId(review.toiletId, 8)}
                              </p>
                            </div>
                          </td>
                          <td>
                            <div className="min-w-[8.5rem]">
                              {canViewUsers ? (
                                <Link
                                  href={`/users/${review.userId}`}
                                  className="link-underline text-xs font-medium text-brand-700 hover:text-brand-800"
                                >
                                  {author}
                                </Link>
                              ) : (
                                <p className="text-xs font-medium text-ink-soft">
                                  {author}
                                </p>
                              )}
                              <p className="mono-code mt-0.5 text-[0.64rem] text-muted">
                                #{shortId(review.userId, 8)}
                              </p>
                              {review.visitedAt ? (
                                <p className="mt-1 text-[0.68rem] whitespace-nowrap text-muted">
                                  Ghé ngày {formatDate(review.visitedAt)}
                                </p>
                              ) : null}
                            </div>
                          </td>
                          <td>
                            <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                              {formatDateTime(review.createdAt)}
                            </span>
                          </td>
                          {canDelete ? (
                            <td className="text-right">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm text-[#a63d2b] hover:border-coral/50"
                                onClick={() => openDeleteDialog(review)}
                                aria-label={`Xoá đánh giá ${review.rating.toFixed(1)} sao của ${author} cho ${toiletName}`}
                              >
                                <IconTrash />
                                Xoá
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted">
                  Hiển thị{" "}
                  <span className="font-semibold text-ink-soft">
                    {formatNumber(data.items.length)}
                  </span>{" "}
                  / {formatNumber(total)} đánh giá · Trang {page}/{totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => goToPage(Math.max(1, page - 1))}
                    disabled={page <= 1 || query.isFetching}
                  >
                    <IconChevronLeft />
                    Trang trước
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => goToPage(Math.min(totalPages, page + 1))}
                    disabled={page >= totalPages || query.isFetching}
                  >
                    Trang sau
                    <IconChevronRight />
                  </button>
                </div>
              </div>
            </>
          )
        ) : null}
      </section>

      {reviewToDelete ? (
        <ConfirmDialog
          open
          title="Xoá đánh giá này?"
          description={
            <>
              <span>
                Đánh giá{" "}
                <strong className="font-semibold text-ink">
                  {reviewToDelete.rating.toFixed(1)} sao
                </strong>{" "}
                của{" "}
                <strong className="font-semibold text-ink">
                  {reviewAuthorName(reviewToDelete)}
                </strong>{" "}
                cho{" "}
                <strong className="font-semibold text-ink">
                  {reviewToDelete.toiletName?.trim() ||
                    `WC #${shortId(reviewToDelete.toiletId, 8)}`}
                </strong>{" "}
                sẽ bị xoá vĩnh viễn.
              </span>
              <span className="mt-1.5 block">
                Ảnh đính kèm của đánh giá cũng bị gỡ. Điểm trung bình và trạng
                thái xác minh của WC sẽ được tính lại tự động.
              </span>
            </>
          }
          confirmLabel="Xoá đánh giá"
          cancelLabel="Giữ lại"
          tone="danger"
          isPending={deleting}
          error={deleteError}
          onConfirm={handleDeleteReview}
          onClose={closeDeleteDialog}
        />
      ) : null}
    </div>
  );
}

function ReviewsTableSkeleton({ showActions }: { showActions: boolean }) {
  return (
    <div role="status" aria-live="polite" aria-label="Đang tải danh sách đánh giá">
      <div className="table-scroll">
        <table
          className={`data-table ${showActions ? "min-w-[66rem]" : "min-w-[58rem]"}`}
        >
          <thead>
            <tr>
              <th>Đánh giá</th>
              <th>Nội dung</th>
              <th>WC</th>
              <th>Người viết</th>
              <th>Thời gian</th>
              {showActions ? <th className="text-right">Thao tác</th> : null}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }).map((_, index) => (
              <tr key={index}>
                <td>
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="mt-2 h-3 w-12" />
                </td>
                <td>
                  <Skeleton className="h-3 w-44" />
                  <Skeleton className="mt-2 h-3 w-32" />
                </td>
                <td>
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="mt-2 h-3 w-16" />
                </td>
                <td>
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="mt-2 h-3 w-16" />
                </td>
                <td>
                  <Skeleton className="h-3 w-28" />
                </td>
                {showActions ? (
                  <td>
                    <div className="flex justify-end">
                      <Skeleton className="h-8 w-16 rounded-lg" />
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
