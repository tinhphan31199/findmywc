"use client";

import { Suspense, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import ReportProcessDialog from "@/components/ReportProcessDialog";
import Skeleton from "@/components/Skeleton";
import { ReportStatusBadge, ReportTypeBadge } from "@/components/StatusBadge";
import {
  IconChevronLeft,
  IconChevronRight,
  IconEye,
  IconFlag,
  IconLock,
  IconRefresh,
  IconSearch,
  IconShield,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import {
  REPORT_STATUS_LABELS,
  formatDateTime,
  formatNumber,
  reportTypeLabel,
  shortId,
} from "@/lib/format";
import {
  EMPTY_REPORT_FILTERS,
  REPORT_PAGE_SIZE,
  REPORT_STATUS_OPTIONS,
  REPORT_TYPE_OPTIONS,
  buildReportSearchParams,
  hasActiveReportFilters,
  reportReporterName,
} from "@/lib/reports";
import type { ReportFilterValues } from "@/lib/reports";
import type {
  PagedResult,
  Report,
  ReportStatus,
  ReportType,
} from "@/lib/types";

export default function ReportsPage() {
  return (
    <Suspense fallback={<ReportsFallback />}>
      <ReportsQueue />
    </Suspense>
  );
}

function ReportsQueue() {
  const { can } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const toiletIdParam = (searchParams.get("toiletId") ?? "").trim();

  const [filters, setFilters] = useState<ReportFilterValues>({
    ...EMPTY_REPORT_FILTERS,
    toiletId: toiletIdParam,
  });
  const [queryDraft, setQueryDraft] = useState("");
  const [page, setPage] = useState(1);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [syncedToiletId, setSyncedToiletId] = useState(toiletIdParam);

  if (syncedToiletId !== toiletIdParam) {
    setSyncedToiletId(toiletIdParam);
    setFilters((current) => ({ ...current, toiletId: toiletIdParam }));
    setPage(1);
    setSelectedReport(null);
  }

  const canRead = can("reports.read");
  const canWrite = can("reports.write");
  const canReadAudit = can("audit.read");
  const canViewUsers = can("users.read");
  const activeFilters = hasActiveReportFilters(filters);
  const hasToiletFilter = Boolean(filters.toiletId.trim());

  const queryString = buildReportSearchParams(filters, {
    page,
    pageSize: REPORT_PAGE_SIZE,
  }).toString();
  const query = useQuery({
    queryKey: ["reports", queryString],
    queryFn: () =>
      adminFetch<PagedResult<Report>>(`/api/admin/reports?${queryString}`),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });

  function applyFilter<K extends keyof ReportFilterValues>(
    key: K,
    value: ReportFilterValues[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters((current) => ({ ...current, q: queryDraft }));
    setPage(1);
  }

  function clearToiletFilter() {
    setFilters((current) => ({ ...current, toiletId: "" }));
    setPage(1);
    if (toiletIdParam) {
      router.replace("/reports");
    }
  }

  function handleResetFilters() {
    setQueryDraft("");
    setFilters(EMPTY_REPORT_FILTERS);
    setPage(1);
    if (toiletIdParam) {
      router.replace("/reports");
    }
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }

  function handleProcessed() {
    void queryClient.invalidateQueries({ queryKey: ["reports"] });
    void queryClient.invalidateQueries({ queryKey: ["toilet"] });
    void queryClient.invalidateQueries({ queryKey: ["toilets"] });
    void queryClient.invalidateQueries({ queryKey: ["users"] });
    void queryClient.invalidateQueries({ queryKey: ["user"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["audit"] });
  }

  if (!canRead) {
    return (
      <div>
        <PageHeader
          kicker="WC Finder · Cộng đồng"
          title="Báo cáo"
          description="Theo dõi và xử lý báo cáo cộng đồng về các địa điểm WC."
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền xem báo cáo"
          description="Vai trò của bạn không bao gồm quyền truy cập hàng đợi báo cáo cộng đồng."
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
  const totalPages = Math.max(1, Math.ceil(total / REPORT_PAGE_SIZE));
  const toiletFilterLabel =
    data?.items
      .find((item) => item.toiletId === filters.toiletId)
      ?.toiletName?.trim() || `WC #${shortId(filters.toiletId, 8)}`;

  return (
    <div>
      <PageHeader
        kicker="WC Finder · Cộng đồng"
        title="Báo cáo"
        description="Theo dõi và xử lý phản hồi của người dùng về WC sai thông tin, đóng cửa hoặc không đạt điều kiện sử dụng."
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
          aria-label="Bộ lọc báo cáo cộng đồng"
        >
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1.5fr)_repeat(2,minmax(10rem,1fr))_auto]">
            <div className="relative sm:col-span-2 xl:col-span-1">
              <label htmlFor="report-search" className="sr-only">
                Tìm kiếm báo cáo theo WC, nội dung hoặc người gửi
              </label>
              <IconSearch
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="report-search"
                type="search"
                className="input pl-9"
                placeholder="Tên WC, địa chỉ, nội dung, người gửi…"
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
              aria-label="Lọc theo trạng thái báo cáo"
              className="select"
              value={filters.status}
              onChange={(event) =>
                applyFilter("status", event.target.value as ReportStatus | "")
              }
            >
              <option value="">Tất cả trạng thái</option>
              {REPORT_STATUS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {REPORT_STATUS_LABELS[value]}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo loại báo cáo"
              className="select"
              value={filters.type}
              onChange={(event) =>
                applyFilter("type", event.target.value as ReportType | "")
              }
            >
              <option value="">Mọi loại báo cáo</option>
              {REPORT_TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {reportTypeLabel(value)}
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

          {hasToiletFilter ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2.5 text-xs text-ink-soft">
              <span className="chip chip-info">
                Đang lọc theo WC #{shortId(filters.toiletId, 8)}
              </span>
              {toiletFilterLabel !== `WC #${shortId(filters.toiletId, 8)}` ? (
                <span className="font-medium text-ink-soft">
                  {toiletFilterLabel}
                </span>
              ) : null}
              <Link
                href={`/toilets/${filters.toiletId}`}
                className="link-underline font-medium text-brand-700 hover:text-brand-800"
              >
                Xem hồ sơ WC
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm ml-auto"
                onClick={clearToiletFilter}
              >
                Bỏ lọc WC
              </button>
            </div>
          ) : null}
        </form>
      </div>

      <section className="panel mt-3 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="panel-title text-base">Hàng đợi báo cáo</h2>
            {data ? (
              <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                {formatNumber(data.total)} báo cáo
              </span>
            ) : null}
          </div>
          {activeFilters ? (
            <span className="text-xs text-muted">Đang áp dụng bộ lọc</span>
          ) : null}
        </div>

        {query.isLoading ? <ReportsTableSkeleton /> : null}

        {query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải danh sách báo cáo"
              message={errorMessage(
                query.error,
                "Không thể tải hàng đợi báo cáo. Vui lòng thử lại.",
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
                  title="Không tìm thấy báo cáo phù hợp"
                  description="Không có báo cáo nào khớp bộ lọc hiện tại. Thử nới lỏng hoặc xoá bộ lọc để xem thêm."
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
                  icon={<IconFlag className="h-5 w-5" />}
                  title="Chưa có báo cáo nào"
                  description="Khi người dùng gửi phản hồi về WC sai thông tin, đóng cửa hoặc không sạch sẽ, báo cáo sẽ xuất hiện tại đây."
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
                <table className="data-table min-w-[68rem]">
                  <thead>
                    <tr>
                      <th>Loại báo cáo</th>
                      <th>WC bị báo cáo</th>
                      <th>Người gửi</th>
                      <th>Nội dung</th>
                      <th>Trạng thái</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((report) => {
                      const reporter = reportReporterName(report);
                      const toiletName =
                        report.toiletName?.trim() ||
                        `WC #${shortId(report.toiletId, 8)}`;
                      return (
                        <tr key={report.id}>
                          <td>
                            <div className="min-w-[9rem]">
                              <ReportTypeBadge type={report.type} />
                              <p className="mono-code mt-1 text-[0.64rem] text-muted">
                                #{shortId(report.id, 8)}
                              </p>
                              <p className="mt-0.5 font-mono text-[0.68rem] whitespace-nowrap text-muted">
                                {formatDateTime(report.createdAt)}
                              </p>
                            </div>
                          </td>
                          <td>
                            <div className="min-w-[13rem] max-w-[20rem]">
                              <Link
                                href={`/toilets/${report.toiletId}`}
                                className="font-display text-[0.98rem] leading-snug font-semibold text-ink hover:text-brand-700"
                              >
                                {toiletName}
                              </Link>
                              <p
                                className="mt-0.5 line-clamp-1 text-xs text-muted"
                                title={report.toiletAddress ?? undefined}
                              >
                                {report.toiletAddress?.trim() ||
                                  "Chưa có địa chỉ"}
                              </p>
                              <p className="mono-code mt-1 text-[0.64rem] text-muted">
                                #{shortId(report.toiletId, 8)}
                              </p>
                            </div>
                          </td>
                          <td>
                            <div className="min-w-[8rem]">
                              {canViewUsers ? (
                                <Link
                                  href={`/users/${report.userId}`}
                                  className="link-underline text-xs font-medium text-brand-700 hover:text-brand-800"
                                >
                                  {reporter}
                                </Link>
                              ) : (
                                <p className="text-xs font-medium text-ink-soft">
                                  {reporter}
                                </p>
                              )}
                              <p className="mono-code mt-0.5 text-[0.64rem] text-muted">
                                #{shortId(report.userId, 8)}
                              </p>
                            </div>
                          </td>
                          <td>
                            <p
                              className="line-clamp-3 max-w-[18rem] text-xs leading-relaxed text-ink-soft"
                              title={report.comment ?? undefined}
                            >
                              {report.comment?.trim() || "Không có mô tả"}
                            </p>
                          </td>
                          <td>
                            <ReportStatusBadge status={report.status} />
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setSelectedReport(report)}
                              aria-label={`${
                                canWrite ? "Xử lý" : "Xem"
                              } báo cáo ${reportTypeLabel(report.type)} của ${toiletName}`}
                            >
                              {canWrite ? <IconShield /> : <IconEye />}
                              {canWrite ? "Xử lý" : "Xem"}
                            </button>
                          </td>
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
                  / {formatNumber(total)} báo cáo · Trang {page}/{totalPages}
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

      {selectedReport ? (
        <ReportProcessDialog
          key={selectedReport.id}
          report={selectedReport}
          canWrite={canWrite}
          canReadAudit={canReadAudit}
          canViewUsers={canViewUsers}
          onProcessed={handleProcessed}
          onClose={() => setSelectedReport(null)}
        />
      ) : null}
    </div>
  );
}

function ReportsFallback() {
  return (
    <div>
      <PageHeader
        kicker="WC Finder · Cộng đồng"
        title="Báo cáo"
        description="Theo dõi và xử lý phản hồi của người dùng về WC sai thông tin, đóng cửa hoặc không đạt điều kiện sử dụng."
      />
      <div className="panel mt-5 p-4" role="status" aria-label="Đang tải trang báo cáo">
        <div className="space-y-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    </div>
  );
}

function ReportsTableSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Đang tải danh sách báo cáo">
      <div className="table-scroll">
        <table className="data-table min-w-[68rem]">
          <thead>
            <tr>
              <th>Loại báo cáo</th>
              <th>WC bị báo cáo</th>
              <th>Người gửi</th>
              <th>Nội dung</th>
              <th>Trạng thái</th>
              <th className="text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }).map((_, index) => (
              <tr key={index}>
                <td>
                  <Skeleton className="h-5 w-24 rounded-full" />
                  <Skeleton className="mt-2 h-3 w-16" />
                </td>
                <td>
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="mt-2 h-3 w-48" />
                </td>
                <td>
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="mt-2 h-3 w-16" />
                </td>
                <td>
                  <Skeleton className="h-3 w-44" />
                  <Skeleton className="mt-2 h-3 w-32" />
                </td>
                <td>
                  <Skeleton className="h-5 w-20 rounded-full" />
                </td>
                <td>
                  <div className="flex justify-end">
                    <Skeleton className="h-8 w-20 rounded-lg" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
