"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import Skeleton from "@/components/Skeleton";
import {
  ToiletStatusBadge,
  VerificationStatusBadge,
} from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import {
  IconCamera,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconEdit,
  IconMapPin,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconStar,
} from "@/components/icons";
import { adminDownload, adminFetch, errorMessage } from "@/lib/client";
import {
  formatCoordinate,
  formatDateTime,
  formatNumber,
  genderLabel,
  shortId,
  toiletTypeLabel,
} from "@/lib/format";
import {
  EMPTY_TOILET_FILTERS,
  TOILET_PAGE_SIZE,
  buildToiletSearchParams,
  hasActiveToiletFilters,
} from "@/lib/toilets";
import type { ToiletFilterValues } from "@/lib/toilets";
import type {
  Gender,
  PagedResult,
  ToiletListItem,
  ToiletStatus,
  ToiletType,
  VerificationStatus,
} from "@/lib/types";

const STATUS_OPTIONS: ToiletStatus[] = ["ACTIVE", "HIDDEN"];
const VERIFICATION_OPTIONS: VerificationStatus[] = [
  "UNVERIFIED",
  "COMMUNITY_VERIFIED",
  "ADMIN_VERIFIED",
  "REPORTED",
  "CLOSED",
];
const TYPE_OPTIONS: ToiletType[] = [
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
];
const GENDER_OPTIONS: Gender[] = ["MALE", "FEMALE", "UNISEX"];

export default function ToiletsPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const [filters, setFilters] = useState<ToiletFilterValues>(
    EMPTY_TOILET_FILTERS,
  );
  const [queryDraft, setQueryDraft] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const canWrite = can("toilets.write");
  const canExport = can("export.run");
  const activeFilters = hasActiveToiletFilters(filters);

  const searchParams = buildToiletSearchParams(filters, {
    page,
    pageSize: TOILET_PAGE_SIZE,
  });
  const queryString = searchParams.toString();
  const query = useQuery({
    queryKey: ["toilets", queryString],
    queryFn: () =>
      adminFetch<PagedResult<ToiletListItem>>(
        `/api/admin/toilets?${queryString}`,
      ),
    placeholderData: keepPreviousData,
  });

  const exportParams = buildToiletSearchParams(filters).toString();
  const exportPath = `/api/admin/toilets/export${
    exportParams ? `?${exportParams}` : ""
  }`;

  function applyFilter<K extends keyof ToiletFilterValues>(
    key: K,
    value: ToiletFilterValues[K],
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
    setFilters(EMPTY_TOILET_FILTERS);
    setPage(1);
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }

  async function handleExport() {
    if (exporting) {
      return;
    }
    setExporting(true);
    try {
      const filename = await adminDownload(
        exportPath,
        "wc-finder-toilets.csv",
      );
      toast(`Đã tải ${filename}.`, "success");
    } catch (cause) {
      toast(errorMessage(cause, "Không thể xuất CSV."), "error");
    } finally {
      setExporting(false);
    }
  }

  const isRefreshing = query.isFetching && !query.isLoading;
  const data = query.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / TOILET_PAGE_SIZE));

  return (
    <div>
      <PageHeader
        kicker="WC Finder · Địa điểm"
        title="Danh sách WC"
        description="Tra cứu, kiểm duyệt và cập nhật dữ liệu địa điểm WC trên bản đồ."
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <IconRefresh className={isRefreshing ? "animate-spin" : undefined} />
              {isRefreshing ? "Đang làm mới…" : "Làm mới"}
            </button>
            {canExport ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleExport()}
                disabled={exporting}
              >
                {exporting ? (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                    aria-hidden="true"
                  />
                ) : (
                  <IconDownload />
                )}
                {exporting ? "Đang xuất…" : "Xuất CSV"}
              </button>
            ) : null}
            {canWrite ? (
              <Link href="/toilets/new" className="btn btn-primary btn-sm">
                <IconPlus />
                Thêm WC mới
              </Link>
            ) : null}
          </>
        }
      />

      <div className="sticky top-16 z-20 -mx-4 mt-5 bg-paper/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <form
          onSubmit={handleSearchSubmit}
          noValidate
          className="panel p-3"
          role="search"
          aria-label="Bộ lọc danh sách WC"
        >
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1.5fr)_repeat(4,minmax(8.5rem,1fr))_auto]">
            <div className="relative sm:col-span-2 xl:col-span-1">
              <label htmlFor="toilet-search" className="sr-only">
                Tìm kiếm WC theo tên, địa chỉ, phường xã, địa danh hoặc mã nguồn
              </label>
              <IconSearch
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="toilet-search"
                type="search"
                className="input pl-9"
                placeholder="Tên, địa chỉ, phường xã, địa danh…"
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
              aria-label="Lọc theo trạng thái WC"
              className="select"
              value={filters.status}
              onChange={(event) =>
                applyFilter("status", event.target.value as ToiletStatus | "")
              }
            >
              <option value="">Tất cả trạng thái</option>
              {STATUS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value === "ACTIVE" ? "Đang hoạt động" : "Đã ẩn"}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo trạng thái kiểm duyệt"
              className="select"
              value={filters.verificationStatus}
              onChange={(event) =>
                applyFilter(
                  "verificationStatus",
                  event.target.value as VerificationStatus | "",
                )
              }
            >
              <option value="">Mọi kiểm duyệt</option>
              {VERIFICATION_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value === "UNVERIFIED"
                    ? "Chưa xác minh"
                    : value === "COMMUNITY_VERIFIED"
                      ? "Cộng đồng xác minh"
                      : value === "ADMIN_VERIFIED"
                        ? "Quản trị xác minh"
                        : value === "REPORTED"
                          ? "Bị báo cáo"
                          : "Đã đóng cửa"}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo loại WC"
              className="select"
              value={filters.toiletType}
              onChange={(event) =>
                applyFilter("toiletType", event.target.value as ToiletType | "")
              }
            >
              <option value="">Mọi loại WC</option>
              {TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {toiletTypeLabel(value)}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo giới tính sử dụng"
              className="select"
              value={filters.gender}
              onChange={(event) =>
                applyFilter("gender", event.target.value as Gender | "")
              }
            >
              <option value="">Mọi giới tính</option>
              {GENDER_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {genderLabel(value)}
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
            <h2 className="panel-title text-base">Kết quả</h2>
            {data ? (
              <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                {formatNumber(data.total)} điểm
              </span>
            ) : null}
          </div>
          {activeFilters ? (
            <span className="text-xs text-muted">Đang áp dụng bộ lọc</span>
          ) : null}
        </div>

        {query.isLoading ? <ToiletsTableSkeleton /> : null}

        {query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải danh sách WC"
              message={errorMessage(
                query.error,
                "Không thể tải danh sách địa điểm. Vui lòng thử lại.",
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
                  title="Không tìm thấy WC phù hợp"
                  description="Không có địa điểm nào khớp bộ lọc hiện tại. Thử nới lỏng hoặc xoá bộ lọc để xem thêm."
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
                  icon={<IconMapPin className="h-5 w-5" />}
                  title="Chưa có điểm WC nào"
                  description="Hiện chưa có địa điểm WC nào trong hệ thống. Thêm WC đầu tiên hoặc nhập dữ liệu từ CSV."
                  action={
                    canWrite ? (
                      <Link href="/toilets/new" className="btn btn-primary btn-sm">
                        <IconPlus />
                        Thêm WC mới
                      </Link>
                    ) : null
                  }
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
                <table className="data-table min-w-[62rem]">
                  <thead>
                    <tr>
                      <th>Địa điểm WC</th>
                      <th>Phân loại</th>
                      <th>Trạng thái</th>
                      <th>Đánh giá</th>
                      <th>Ảnh</th>
                      <th>Cập nhật</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((toilet) => (
                      <tr key={toilet.id}>
                        <td>
                          <div className="min-w-[13rem] max-w-[22rem]">
                            <Link
                              href={`/toilets/${toilet.id}`}
                              className="font-display text-[0.98rem] leading-snug font-semibold text-ink hover:text-brand-700"
                            >
                              {toilet.name?.trim() || "WC chưa đặt tên"}
                            </Link>
                            <p
                              className="mt-0.5 line-clamp-1 text-xs text-muted"
                              title={toilet.address ?? undefined}
                            >
                              {toilet.address?.trim() ||
                                `Tọa độ ${formatCoordinate(toilet.latitude)}, ${formatCoordinate(toilet.longitude)}`}
                            </p>
                            {toilet.ward?.trim() || toilet.landmarks?.trim() ? (
                              <p className="mt-0.5 line-clamp-1 text-[0.68rem] text-muted">
                                {[toilet.ward?.trim(), toilet.landmarks?.trim()]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                            <p className="mono-code mt-1 line-clamp-1 text-[0.64rem] text-muted">
                              #{shortId(toilet.id, 8)}
                              {toilet.source ? ` · ${toilet.source}` : ""}
                              {toilet.sourceId ? ` · ${toilet.sourceId}` : ""}
                            </p>
                          </div>
                        </td>
                        <td>
                          <p className="text-xs font-medium whitespace-nowrap text-ink-soft">
                            {toilet.toiletType
                              ? toiletTypeLabel(toilet.toiletType)
                              : "Chưa phân loại"}
                          </p>
                          <p className="mt-0.5 text-xs whitespace-nowrap text-muted">
                            {toilet.gender
                              ? genderLabel(toilet.gender)
                              : "Không chỉ định"}
                            {toilet.isFree === true
                              ? " · Miễn phí"
                              : toilet.isFree === false
                                ? " · Thu phí"
                                : ""}
                          </p>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1.5">
                            <ToiletStatusBadge status={toilet.status} />
                            <VerificationStatusBadge
                              status={toilet.verificationStatus}
                            />
                          </div>
                        </td>
                        <td>
                          {toilet.rating !== null ? (
                            <>
                              <p className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink">
                                <IconStar className="h-3.5 w-3.5 text-amber" />
                                {toilet.rating.toFixed(1)}
                              </p>
                              <p className="mt-0.5 text-[0.68rem] whitespace-nowrap text-muted">
                                {formatNumber(toilet.reviewCount)} đánh giá
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="text-xs text-muted">Chưa có điểm</p>
                              <p className="mt-0.5 font-mono text-[0.68rem] whitespace-nowrap text-muted">
                                {formatNumber(toilet.reviewCount)} đánh giá
                              </p>
                            </>
                          )}
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-ink-soft">
                            <IconCamera className="h-3.5 w-3.5 text-muted" />
                            {formatNumber(toilet.activePhotoCount)}
                          </span>
                        </td>
                        <td>
                          <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                            {formatDateTime(toilet.updatedAt ?? toilet.createdAt)}
                          </span>
                        </td>
                        <td className="text-right">
                          <Link
                            href={`/toilets/${toilet.id}${
                              canWrite ? "#toilet-form" : ""
                            }`}
                            className="btn btn-secondary btn-sm"
                            aria-label={
                              canWrite
                                ? `Sửa ${toilet.name?.trim() || "WC chưa đặt tên"}`
                                : `Xem ${toilet.name?.trim() || "WC chưa đặt tên"}`
                            }
                          >
                            {canWrite ? <IconEdit /> : <IconChevronRight />}
                            {canWrite ? "Sửa" : "Xem"}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted">
                  Hiển thị{" "}
                  <span className="font-semibold text-ink-soft">
                    {formatNumber(data.items.length)}
                  </span>{" "}
                  / {formatNumber(total)} WC · Trang {page}/{totalPages}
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
    </div>
  );
}

function ToiletsTableSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Đang tải danh sách WC">
      <div className="table-scroll">
        <table className="data-table min-w-[62rem]">
          <thead>
            <tr>
              <th>Địa điểm WC</th>
              <th>Phân loại</th>
              <th>Trạng thái</th>
              <th>Đánh giá</th>
              <th>Ảnh</th>
              <th>Cập nhật</th>
              <th className="text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }).map((_, index) => (
              <tr key={index}>
                <td>
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="mt-2 h-3 w-64" />
                  <Skeleton className="mt-1.5 h-2.5 w-28" />
                </td>
                <td>
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="mt-2 h-3 w-20" />
                </td>
                <td>
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="mt-2 h-5 w-24" />
                </td>
                <td>
                  <Skeleton className="h-3.5 w-10" />
                  <Skeleton className="mt-2 h-3 w-16" />
                </td>
                <td>
                  <Skeleton className="h-4 w-8" />
                </td>
                <td>
                  <Skeleton className="h-3.5 w-28" />
                </td>
                <td className="text-right">
                  <Skeleton className="ml-auto h-8 w-20" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
