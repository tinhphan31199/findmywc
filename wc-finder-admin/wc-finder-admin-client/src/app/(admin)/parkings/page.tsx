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
import ParkingFormDialog from "@/components/ParkingFormDialog";
import Skeleton from "@/components/Skeleton";
import { ParkingStatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import {
  IconChevronLeft,
  IconChevronRight,
  IconEdit,
  IconLock,
  IconParking,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import {
  formatCoordinate,
  formatDateTime,
  formatNumber,
  parkingCoveredLabel,
  parkingFeeLabel,
  parkingKindLabel,
  parkingStatusLabel,
  shortId,
} from "@/lib/format";
import {
  EMPTY_PARKING_FILTERS,
  PARKING_PAGE_SIZE,
  buildParkingSearchParams,
  hasActiveParkingFilters,
  parkingFormToPayload,
} from "@/lib/parkings";
import type { ParkingFilterValues, ParkingFormValues } from "@/lib/parkings";
import type {
  PagedResult,
  Parking,
  ParkingKind,
  ParkingStatus,
} from "@/lib/types";

const KIND_OPTIONS: ParkingKind[] = ["motorbike", "car", "mixed"];
const STATUS_OPTIONS: ParkingStatus[] = ["ACTIVE", "HIDDEN"];

const HEADER_KICKER = "Bãi đỗ xe · Điều hành";
const HEADER_TITLE = "Bãi đỗ xe";
const HEADER_DESCRIPTION =
  "Quản lý các bãi đỗ xe dùng để gợi ý điểm đỗ cho xe máy và ô tô khi tìm đường.";

type ParkingDialogState =
  | { mode: "create" }
  | { mode: "edit"; parking: Parking }
  | null;

export default function ParkingsPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const canRead = can("parkings.read");
  const canWrite = can("parkings.write");
  const canDelete = can("parkings.delete");

  const [filters, setFilters] = useState<ParkingFilterValues>(
    EMPTY_PARKING_FILTERS,
  );
  const [queryDraft, setQueryDraft] = useState("");
  const [page, setPage] = useState(1);

  const [dialog, setDialog] = useState<ParkingDialogState>(null);
  const [dialogPending, setDialogPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Parking | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const activeFilters = hasActiveParkingFilters(filters);
  const searchParams = buildParkingSearchParams(filters, {
    page,
    pageSize: PARKING_PAGE_SIZE,
  });
  const queryString = searchParams.toString();
  const query = useQuery({
    queryKey: ["parkings", queryString],
    queryFn: () =>
      adminFetch<PagedResult<Parking>>(`/api/admin/parkings?${queryString}`),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });

  function applyFilter<K extends keyof ParkingFilterValues>(
    key: K,
    value: ParkingFilterValues[K],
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
    setFilters(EMPTY_PARKING_FILTERS);
    setPage(1);
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }

  function openCreateDialog() {
    setDialogError(null);
    setDialog({ mode: "create" });
  }

  function openEditDialog(parking: Parking) {
    setDialogError(null);
    setDialog({ mode: "edit", parking });
  }

  function closeDialog() {
    if (dialogPending) {
      return;
    }
    setDialog(null);
    setDialogError(null);
  }

  function openDeleteDialog(parking: Parking) {
    setDeleteError(null);
    setDeleteTarget(parking);
  }

  function closeDeleteDialog() {
    if (deletePending) {
      return;
    }
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function invalidateParkingQueries() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["parkings"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  async function handleDialogSubmit(values: ParkingFormValues) {
    if (!dialog) {
      return;
    }
    const payload = parkingFormToPayload(values);
    setDialogPending(true);
    setDialogError(null);
    try {
      if (dialog.mode === "create") {
        const created = await adminFetch<Parking>("/api/admin/parkings", {
          method: "POST",
          body: payload,
        });
        await invalidateParkingQueries();
        setDialog(null);
        if (page !== 1) {
          setPage(1);
        }
        toast(`Đã thêm bãi đỗ xe ${created.name}.`, "success");
      } else {
        const updated = await adminFetch<Parking>(
          `/api/admin/parkings/${dialog.parking.id}`,
          {
            method: "PUT",
            body: payload,
          },
        );
        await invalidateParkingQueries();
        setDialog(null);
        toast(`Đã cập nhật bãi đỗ xe ${updated.name}.`, "success");
      }
    } catch (cause) {
      setDialogError(
        errorMessage(
          cause,
          "Không thể lưu bãi đỗ xe. Vui lòng kiểm tra lại thông tin.",
        ),
      );
    } finally {
      setDialogPending(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) {
      return;
    }
    const target = deleteTarget;
    const currentItemCount = query.data?.items.length ?? 0;
    setDeletePending(true);
    setDeleteError(null);
    try {
      await adminFetch<void>(`/api/admin/parkings/${target.id}`, {
        method: "DELETE",
      });
      await invalidateParkingQueries();
      if (page > 1 && currentItemCount <= 1) {
        setPage(page - 1);
      }
      setDeleteTarget(null);
      toast(`Đã xoá bãi đỗ xe ${target.name}.`, "success");
    } catch (cause) {
      setDeleteError(
        errorMessage(cause, "Không thể xoá bãi đỗ xe. Vui lòng thử lại."),
      );
    } finally {
      setDeletePending(false);
    }
  }

  if (!canRead) {
    return (
      <div className="pb-8">
        <PageHeader
          kicker={HEADER_KICKER}
          title={HEADER_TITLE}
          description={HEADER_DESCRIPTION}
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền xem bãi đỗ xe"
          description="Tài khoản của bạn không được phép truy cập danh sách bãi đỗ xe."
          action={
            <Link href="/dashboard" className="btn btn-secondary">
              Về tổng quan
            </Link>
          }
        />
      </div>
    );
  }

  const isRefreshing = query.isFetching && !query.isLoading;
  const data = query.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PARKING_PAGE_SIZE));

  return (
    <div className="pb-8">
      <PageHeader
        kicker={HEADER_KICKER}
        title={HEADER_TITLE}
        description={HEADER_DESCRIPTION}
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
            {canWrite ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openCreateDialog}
              >
                <IconPlus />
                Thêm bãi đỗ xe
              </button>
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
          aria-label="Bộ lọc danh sách bãi đỗ xe"
        >
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1.5fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_auto]">
            <div className="relative sm:col-span-2 xl:col-span-1">
              <label htmlFor="parking-search" className="sr-only">
                Tìm kiếm bãi đỗ xe theo tên, địa chỉ hoặc mã nguồn
              </label>
              <IconSearch
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="parking-search"
                type="search"
                className="input pl-9"
                placeholder="Tên, địa chỉ hoặc mã nguồn…"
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
              aria-label="Lọc theo loại bãi đỗ"
              className="select"
              value={filters.kind}
              onChange={(event) =>
                applyFilter("kind", event.target.value as ParkingKind | "")
              }
            >
              <option value="">Mọi loại bãi đỗ</option>
              {KIND_OPTIONS.map((kind) => (
                <option key={kind} value={kind}>
                  {parkingKindLabel(kind)}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo trạng thái bãi đỗ"
              className="select"
              value={filters.status}
              onChange={(event) =>
                applyFilter("status", event.target.value as ParkingStatus | "")
              }
            >
              <option value="">Tất cả trạng thái</option>
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {parkingStatusLabel(status)}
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
                {formatNumber(data.total)} bãi đỗ
              </span>
            ) : null}
          </div>
          {activeFilters ? (
            <span className="text-xs text-muted">Đang áp dụng bộ lọc</span>
          ) : null}
        </div>

        {query.isLoading ? <ParkingsTableSkeleton /> : null}

        {query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải danh sách bãi đỗ xe"
              message={errorMessage(
                query.error,
                "Không thể tải danh sách bãi đỗ xe. Vui lòng thử lại.",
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
                  title="Không tìm thấy bãi đỗ xe phù hợp"
                  description="Không có bãi đỗ xe nào khớp bộ lọc hiện tại. Thử nới lỏng hoặc xoá bộ lọc để xem thêm."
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
                  icon={<IconParking className="h-5 w-5" />}
                  title="Chưa có bãi đỗ xe nào"
                  description="Thêm bãi đỗ xe đầu tiên để bắt đầu quản lý điểm đỗ cho xe máy và ô tô."
                  action={
                    canWrite ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={openCreateDialog}
                      >
                        <IconPlus />
                        Thêm bãi đỗ xe
                      </button>
                    ) : undefined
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
                <table className="data-table min-w-[64rem]">
                  <thead>
                    <tr>
                      <th>Bãi đỗ xe</th>
                      <th>Loại & sức chứa</th>
                      <th>Tiện ích</th>
                      <th>Trạng thái</th>
                      <th>Cập nhật</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((parking) => (
                      <tr key={parking.id}>
                        <td>
                          <div className="min-w-[15rem] max-w-[24rem]">
                            <p className="font-display text-[0.98rem] leading-snug font-semibold text-ink">
                              {parking.name}
                            </p>
                            <p
                              className="mt-0.5 line-clamp-1 text-xs text-muted"
                              title={parking.address ?? undefined}
                            >
                              {parking.address?.trim() || "Chưa có địa chỉ"}
                            </p>
                            <p className="mono-code mt-1 text-[0.64rem] text-muted">
                              {formatCoordinate(parking.latitude)},{" "}
                              {formatCoordinate(parking.longitude)}
                            </p>
                            <p className="mono-code mt-0.5 line-clamp-1 text-[0.64rem] text-muted">
                              #{shortId(parking.id, 8)} · {parking.source}
                              {parking.sourceId ? ` · ${parking.sourceId}` : ""}
                            </p>
                          </div>
                        </td>
                        <td>
                          <p className="text-xs font-medium whitespace-nowrap text-ink-soft">
                            {parkingKindLabel(parking.kind)}
                          </p>
                          <p className="mt-0.5 text-xs whitespace-nowrap text-muted">
                            {parking.capacity !== null
                              ? `${formatNumber(parking.capacity)} chỗ`
                              : "Chưa rõ sức chứa"}
                          </p>
                        </td>
                        <td>
                          <p className="text-xs whitespace-nowrap text-ink-soft">
                            {parkingFeeLabel(parking.fee)}
                          </p>
                          <p className="mt-0.5 text-xs whitespace-nowrap text-muted">
                            {parkingCoveredLabel(parking.covered)}
                          </p>
                        </td>
                        <td>
                          <ParkingStatusBadge status={parking.status} />
                          <p
                            className="mt-1 max-w-[10rem] truncate text-[0.68rem] text-muted"
                            title={parking.createdBy ?? undefined}
                          >
                            {parking.createdBy?.trim()
                              ? `Tạo bởi ${parking.createdBy.trim()}`
                              : "Không rõ người tạo"}
                          </p>
                        </td>
                        <td>
                          <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                            {formatDateTime(parking.updatedAt)}
                          </span>
                          <p className="mt-0.5 font-mono text-[0.64rem] whitespace-nowrap text-muted">
                            Tạo {formatDateTime(parking.createdAt)}
                          </p>
                        </td>
                        <td className="text-right">
                          {canWrite || canDelete ? (
                            <div className="flex items-center justify-end gap-1.5">
                              {canWrite ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => openEditDialog(parking)}
                                  aria-label={`Sửa ${parking.name}`}
                                >
                                  <IconEdit />
                                  Sửa
                                </button>
                              ) : null}
                              {canDelete ? (
                                <button
                                  type="button"
                                  className="icon-btn text-coral hover:bg-coral-soft/60"
                                  onClick={() => openDeleteDialog(parking)}
                                  aria-label={`Xoá ${parking.name}`}
                                  title="Xoá bãi đỗ xe"
                                >
                                  <IconTrash />
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-[0.68rem] font-medium text-muted">
                              Chỉ xem
                            </span>
                          )}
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
                  / {formatNumber(total)} bãi đỗ · Trang {page}/{totalPages}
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

      {dialog ? (
        <ParkingFormDialog
          mode={dialog.mode}
          parking={dialog.mode === "edit" ? dialog.parking : undefined}
          pending={dialogPending}
          error={dialogError}
          onClearError={() => setDialogError(null)}
          onSubmit={handleDialogSubmit}
          onClose={closeDialog}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Xoá bãi đỗ xe?"
        description={
          deleteTarget ? (
            <span>
              Bạn sắp xoá <strong>{deleteTarget.name}</strong>
              {deleteTarget.address?.trim()
                ? ` (${deleteTarget.address.trim()})`
                : ""}
              . Hành động này không thể hoàn tác.
            </span>
          ) : undefined
        }
        confirmLabel="Xoá bãi đỗ xe"
        isPending={deletePending}
        error={deleteError}
        onConfirm={handleDelete}
        onClose={closeDeleteDialog}
      />
    </div>
  );
}

function ParkingsTableSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Đang tải danh sách bãi đỗ xe"
    >
      <div className="table-scroll">
        <table className="data-table min-w-[64rem]">
          <thead>
            <tr>
              <th>Bãi đỗ xe</th>
              <th>Loại & sức chứa</th>
              <th>Tiện ích</th>
              <th>Trạng thái</th>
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
                  <Skeleton className="mt-1.5 h-2.5 w-36" />
                  <Skeleton className="mt-1 h-2.5 w-28" />
                </td>
                <td>
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="mt-2 h-3 w-20" />
                </td>
                <td>
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="mt-2 h-3 w-24" />
                </td>
                <td>
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="mt-2 h-3 w-28" />
                </td>
                <td>
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="mt-1.5 h-3 w-24" />
                </td>
                <td className="text-right">
                  <Skeleton className="ml-auto h-8 w-24" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
