"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import {
  ProvinceFormDialog,
  WardFormDialog,
} from "@/components/ProvinceDialogs";
import Skeleton from "@/components/Skeleton";
import { useToast } from "@/components/ToastProvider";
import {
  IconEdit,
  IconLock,
  IconMap,
  IconMapPin,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import { formatNumber } from "@/lib/format";
import {
  buildProvinceCreatePayload,
  buildProvinceSearchParams,
  buildProvinceUpdatePayload,
  buildWardCreatePayload,
  buildWardSearchParams,
  buildWardUpdatePayload,
} from "@/lib/provinces";
import type { ProvinceFormValues, WardFormValues } from "@/lib/provinces";
import type { Province, Ward } from "@/lib/types";

type ProvinceDialogState =
  | { mode: "create" }
  | { mode: "edit"; province: Province }
  | null;

type WardDialogState =
  | { mode: "create" }
  | { mode: "edit"; ward: Ward }
  | null;

function ProvinceListSkeleton() {
  return (
    <div
      className="space-y-3 p-4"
      role="status"
      aria-label="Đang tải danh sách tỉnh/thành"
    >
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="rounded-xl border border-line/70 p-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="mt-2 h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

function WardListSkeleton() {
  return (
    <div
      className="space-y-3 p-4"
      role="status"
      aria-label="Đang tải danh sách phường/xã"
    >
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="rounded-xl border border-line/70 p-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="mt-2 h-3 w-2/5" />
        </div>
      ))}
    </div>
  );
}

const HEADER_KICKER = "WC Finder · Địa bàn";
const HEADER_TITLE = "Tỉnh/thành & phường/xã";
const HEADER_DESCRIPTION =
  "Quản lý danh mục địa bàn hành chính dùng cho bộ lọc WC và nhập liệu địa chỉ.";

export default function ProvincesPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canRead = can("provinces.read");
  const canWrite = can("provinces.write");

  const [provinceDraft, setProvinceDraft] = useState("");
  const [provinceQ, setProvinceQ] = useState("");
  const [selectedCode, setSelectedCode] = useState<number | null>(null);
  const [wardDraft, setWardDraft] = useState("");
  const [wardQ, setWardQ] = useState("");

  const [provinceDialog, setProvinceDialog] =
    useState<ProvinceDialogState>(null);
  const [provincePending, setProvincePending] = useState(false);
  const [provinceError, setProvinceError] = useState<string | null>(null);

  const [wardDialog, setWardDialog] = useState<WardDialogState>(null);
  const [wardPending, setWardPending] = useState(false);
  const [wardError, setWardError] = useState<string | null>(null);

  const [deleteProvince, setDeleteProvince] = useState<Province | null>(null);
  const [deleteWard, setDeleteWard] = useState<Ward | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const provinceParams = buildProvinceSearchParams(provinceQ).toString();
  const provinceQuery = useQuery({
    queryKey: ["provinces", provinceParams],
    queryFn: () =>
      adminFetch<Province[]>(
        `/api/admin/provinces${provinceParams ? `?${provinceParams}` : ""}`,
      ),
    enabled: canRead,
  });

  const provinces = provinceQuery.data ?? [];
  const selectedProvince =
    provinces.find((province) => province.code === selectedCode) ??
    provinces[0] ??
    null;
  const selectedProvinceCode = selectedProvince?.code ?? null;

  const wardParams = buildWardSearchParams(wardQ).toString();
  const wardQuery = useQuery({
    queryKey: ["wards", selectedProvinceCode, wardParams],
    queryFn: () => {
      if (selectedProvinceCode === null) {
        return Promise.resolve([] as Ward[]);
      }
      return adminFetch<Ward[]>(
        `/api/admin/provinces/${selectedProvinceCode}/wards${wardParams ? `?${wardParams}` : ""}`,
      );
    },
    enabled: canRead && selectedProvinceCode !== null,
  });

  const wards = wardQuery.data ?? [];
  const isRefreshing =
    (provinceQuery.isFetching && !provinceQuery.isLoading) ||
    (wardQuery.isFetching && !wardQuery.isLoading);

  async function invalidateLocationQueries() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["provinces"] }),
      queryClient.invalidateQueries({ queryKey: ["wards"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  async function handleRefresh() {
    await provinceQuery.refetch();
    if (selectedProvinceCode !== null) {
      await wardQuery.refetch();
    }
  }

  function handleProvinceSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProvinceQ(provinceDraft);
    setSelectedCode(null);
    setWardDraft("");
    setWardQ("");
  }

  function resetProvinceSearch() {
    setProvinceDraft("");
    setProvinceQ("");
    setSelectedCode(null);
    setWardDraft("");
    setWardQ("");
  }

  function selectProvince(code: number) {
    if (code === selectedProvinceCode) {
      return;
    }
    setSelectedCode(code);
    setWardDraft("");
    setWardQ("");
  }

  function handleWardSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWardQ(wardDraft);
  }

  function resetWardSearch() {
    setWardDraft("");
    setWardQ("");
  }

  function openCreateProvince() {
    setProvinceError(null);
    setProvinceDialog({ mode: "create" });
  }

  function openEditProvince(province: Province) {
    setProvinceError(null);
    setProvinceDialog({ mode: "edit", province });
  }

  function closeProvinceDialog() {
    if (provincePending) {
      return;
    }
    setProvinceDialog(null);
    setProvinceError(null);
  }

  function openDeleteProvince(province: Province) {
    if (province.wardCount > 0) {
      toast(
        `Không thể xoá ${province.name}: còn ${formatNumber(province.wardCount)} phường/xã.`,
        "info",
      );
      return;
    }
    setDeleteError(null);
    setDeleteProvince(province);
  }

  function openCreateWard() {
    if (!selectedProvince) {
      return;
    }
    setWardError(null);
    setWardDialog({ mode: "create" });
  }

  function openEditWard(ward: Ward) {
    setWardError(null);
    setWardDialog({ mode: "edit", ward });
  }

  function closeWardDialog() {
    if (wardPending) {
      return;
    }
    setWardDialog(null);
    setWardError(null);
  }

  function openDeleteWard(ward: Ward) {
    setDeleteError(null);
    setDeleteWard(ward);
  }

  function closeDeleteDialogs() {
    if (deletePending) {
      return;
    }
    setDeleteProvince(null);
    setDeleteWard(null);
    setDeleteError(null);
  }

  async function handleProvinceSubmit(values: ProvinceFormValues) {
    if (!provinceDialog) {
      return;
    }
    setProvincePending(true);
    setProvinceError(null);
    try {
      if (provinceDialog.mode === "create") {
        const created = await adminFetch<Province>("/api/admin/provinces", {
          method: "POST",
          body: buildProvinceCreatePayload(values),
        });
        setProvinceDraft("");
        setProvinceQ("");
        setSelectedCode(created.code);
        setWardDraft("");
        setWardQ("");
        await invalidateLocationQueries();
        setProvinceDialog(null);
        toast(`Đã thêm tỉnh/thành ${created.name}.`, "success");
      } else {
        const updated = await adminFetch<Province>(
          `/api/admin/provinces/${provinceDialog.province.code}`,
          {
            method: "PUT",
            body: buildProvinceUpdatePayload(values),
          },
        );
        await invalidateLocationQueries();
        setProvinceDialog(null);
        toast(`Đã cập nhật tỉnh/thành ${updated.name}.`, "success");
      }
    } catch (cause) {
      setProvinceError(
        errorMessage(
          cause,
          "Không thể lưu tỉnh/thành. Vui lòng kiểm tra lại thông tin.",
        ),
      );
    } finally {
      setProvincePending(false);
    }
  }

  async function handleWardSubmit(values: WardFormValues) {
    if (!wardDialog) {
      return;
    }
    if (!selectedProvince) {
      setWardError("Chưa chọn tỉnh/thành để lưu phường/xã.");
      return;
    }
    setWardPending(true);
    setWardError(null);
    try {
      if (wardDialog.mode === "create") {
        const created = await adminFetch<Ward>(
          `/api/admin/provinces/${selectedProvince.code}/wards`,
          {
            method: "POST",
            body: buildWardCreatePayload(values),
          },
        );
        setWardDraft("");
        setWardQ("");
        await invalidateLocationQueries();
        setWardDialog(null);
        toast(`Đã thêm phường/xã ${created.name}.`, "success");
      } else {
        const updated = await adminFetch<Ward>(
          `/api/admin/wards/${wardDialog.ward.code}`,
          {
            method: "PUT",
            body: buildWardUpdatePayload(values),
          },
        );
        await invalidateLocationQueries();
        setWardDialog(null);
        toast(`Đã cập nhật phường/xã ${updated.name}.`, "success");
      }
    } catch (cause) {
      setWardError(
        errorMessage(
          cause,
          "Không thể lưu phường/xã. Vui lòng kiểm tra lại thông tin.",
        ),
      );
    } finally {
      setWardPending(false);
    }
  }

  async function handleDeleteProvince() {
    if (!deleteProvince) {
      return;
    }
    const target = deleteProvince;
    setDeletePending(true);
    setDeleteError(null);
    try {
      await adminFetch<void>(`/api/admin/provinces/${target.code}`, {
        method: "DELETE",
      });
      if (selectedProvinceCode === target.code) {
        setSelectedCode(null);
        setWardDraft("");
        setWardQ("");
      }
      await invalidateLocationQueries();
      setDeleteProvince(null);
      toast(`Đã xoá tỉnh/thành ${target.name}.`, "success");
    } catch (cause) {
      setDeleteError(
        errorMessage(cause, "Không thể xoá tỉnh/thành. Vui lòng thử lại."),
      );
    } finally {
      setDeletePending(false);
    }
  }

  async function handleDeleteWard() {
    if (!deleteWard) {
      return;
    }
    const target = deleteWard;
    setDeletePending(true);
    setDeleteError(null);
    try {
      await adminFetch<void>(`/api/admin/wards/${target.code}`, {
        method: "DELETE",
      });
      await invalidateLocationQueries();
      setDeleteWard(null);
      toast(`Đã xoá phường/xã ${target.name}.`, "success");
    } catch (cause) {
      setDeleteError(
        errorMessage(cause, "Không thể xoá phường/xã. Vui lòng thử lại."),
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
          title="Không có quyền xem địa bàn"
          description="Tài khoản của bạn không được phép truy cập danh mục tỉnh/thành và phường/xã."
          action={
            <Link href="/dashboard" className="btn btn-secondary">
              Về tổng quan
            </Link>
          }
        />
      </div>
    );
  }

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
              onClick={() => void handleRefresh()}
              disabled={isRefreshing || provinceQuery.isLoading}
            >
              <IconRefresh className={isRefreshing ? "animate-spin" : undefined} />
              Làm mới
            </button>
            {canWrite ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openCreateProvince}
              >
                <IconPlus />
                Thêm tỉnh/thành
              </button>
            ) : null}
          </>
        }
      />

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
        <section className="panel overflow-hidden lg:sticky lg:top-24">
          <div className="panel-heading">
            <div>
              <p className="page-kicker">Cấp tỉnh</p>
              <h2 className="panel-title mt-0.5">Tỉnh/thành</h2>
            </div>
            <span className="text-[0.68rem] font-medium text-muted">
              {canWrite ? "Quản trị" : "Chỉ đọc"}
            </span>
          </div>

          <div className="border-b border-line p-3">
            <form
              onSubmit={handleProvinceSearchSubmit}
              role="search"
              aria-label="Tìm tỉnh/thành"
              className="flex gap-2"
            >
              <div className="relative min-w-0 flex-1">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
                  <IconSearch className="h-4 w-4" />
                </span>
                <input
                  type="search"
                  className="input pl-9"
                  placeholder="Tìm theo tên hoặc codename…"
                  value={provinceDraft}
                  onChange={(event) => setProvinceDraft(event.target.value)}
                  aria-label="Tìm tỉnh/thành"
                />
              </div>
              <button
                type="submit"
                className="btn btn-secondary btn-sm shrink-0"
              >
                Tìm
              </button>
            </form>
            {provinceQ ? (
              <div className="mt-2 flex items-center justify-between gap-2 text-[0.68rem] text-muted">
                <span className="min-w-0 truncate">
                  Kết quả cho “{provinceQ}”
                </span>
                <button
                  type="button"
                  className="link-underline shrink-0 font-semibold text-brand-700"
                  onClick={resetProvinceSearch}
                >
                  Xoá tìm kiếm
                </button>
              </div>
            ) : null}
          </div>

          {provinceQuery.isLoading ? (
            <ProvinceListSkeleton />
          ) : provinceQuery.isError ? (
            <div className="p-4">
              <ErrorState
                title="Không thể tải tỉnh/thành"
                message={errorMessage(
                  provinceQuery.error,
                  "Kiểm tra kết nối và thử lại.",
                )}
                onRetry={() => void provinceQuery.refetch()}
              />
            </div>
          ) : provinces.length === 0 ? (
            <div className="p-4">
              {provinceQ ? (
                <EmptyState
                  icon={<IconSearch className="h-5 w-5" />}
                  title="Không tìm thấy tỉnh/thành"
                  description="Không có tỉnh/thành nào khớp từ khoá hiện tại."
                  action={
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={resetProvinceSearch}
                    >
                      Xoá tìm kiếm
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<IconMap className="h-5 w-5" />}
                  title="Chưa có tỉnh/thành"
                  description="Thêm tỉnh/thành đầu tiên để bắt đầu xây dựng danh mục địa bàn."
                  action={
                    canWrite ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={openCreateProvince}
                      >
                        <IconPlus />
                        Thêm tỉnh/thành
                      </button>
                    ) : undefined
                  }
                />
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-[0.68rem] text-muted">
                <span>{formatNumber(provinces.length)} tỉnh/thành</span>
                {selectedProvince ? (
                  <span className="truncate">
                    Đang chọn #{selectedProvince.code}
                  </span>
                ) : null}
              </div>
              <ul className="max-h-[28rem] overflow-y-auto border-t border-line lg:max-h-[calc(100vh-19rem)]">
                {provinces.map((province) => {
                  const isSelected = selectedProvince?.code === province.code;
                  return (
                    <li
                      key={province.code}
                      className={`flex items-stretch border-b border-line transition-colors last:border-b-0 ${
                        isSelected ? "bg-brand-100/50" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectProvince(province.code)}
                        className="min-w-0 flex-1 px-4 py-3 text-left transition-colors hover:bg-surface-muted/60"
                        aria-pressed={isSelected}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-display text-sm font-semibold text-ink">
                              {province.name}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.68rem] text-muted">
                              <span className="mono-code rounded bg-surface-muted px-1.5 py-0.5 text-[0.64rem]">
                                #{province.code}
                              </span>
                              {province.divisionType?.trim() ? (
                                <span className="truncate">
                                  {province.divisionType}
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full border border-line bg-surface px-2 py-0.5 text-[0.64rem] font-medium text-ink-soft">
                            {formatNumber(province.wardCount)} phường/xã
                          </span>
                        </div>
                      </button>
                      {canWrite ? (
                        <div className="flex items-center gap-0.5 pr-2">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => openEditProvince(province)}
                            aria-label={`Sửa ${province.name}`}
                            title="Sửa tỉnh/thành"
                          >
                            <IconEdit />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => openDeleteProvince(province)}
                            disabled={province.wardCount > 0}
                            aria-label={`Xoá ${province.name}`}
                            title={
                              province.wardCount > 0
                                ? `Không thể xoá: còn ${formatNumber(province.wardCount)} phường/xã`
                                : "Xoá tỉnh/thành"
                            }
                          >
                            <IconTrash />
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-heading">
            <div className="min-w-0">
              <p className="page-kicker">Cấp phường/xã</p>
              {selectedProvince ? (
                <>
                  <h2 className="panel-title mt-0.5 truncate">
                    {selectedProvince.name}
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Mã{" "}
                    <span className="mono-code">#{selectedProvince.code}</span>
                    {selectedProvince.divisionType?.trim()
                      ? ` · ${selectedProvince.divisionType}`
                      : ""}
                    {` · ${formatNumber(selectedProvince.wardCount)} phường/xã`}
                    {selectedProvince.codename?.trim() ? (
                      <>
                        {" · "}
                        <span className="mono-code text-[0.68rem]">
                          {selectedProvince.codename}
                        </span>
                      </>
                    ) : null}
                  </p>
                </>
              ) : (
                <h2 className="panel-title mt-0.5">Phường/xã</h2>
              )}
            </div>
            {selectedProvince && canWrite ? (
              <button
                type="button"
                className="btn btn-primary btn-sm shrink-0"
                onClick={openCreateWard}
              >
                <IconPlus />
                Thêm phường/xã
              </button>
            ) : null}
          </div>

          {selectedProvince ? (
            <>
              <div className="border-b border-line p-3">
                <form
                  onSubmit={handleWardSearchSubmit}
                  role="search"
                  aria-label={`Tìm phường/xã thuộc ${selectedProvince.name}`}
                  className="flex gap-2"
                >
                  <div className="relative min-w-0 flex-1">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
                      <IconSearch className="h-4 w-4" />
                    </span>
                    <input
                      type="search"
                      className="input pl-9"
                      placeholder="Tìm phường/xã theo tên hoặc codename…"
                      value={wardDraft}
                      onChange={(event) => setWardDraft(event.target.value)}
                      aria-label="Tìm phường/xã"
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm shrink-0"
                  >
                    Tìm
                  </button>
                </form>
                {wardQ ? (
                  <div className="mt-2 flex items-center justify-between gap-2 text-[0.68rem] text-muted">
                    <span className="min-w-0 truncate">
                      Kết quả cho “{wardQ}”
                    </span>
                    <button
                      type="button"
                      className="link-underline shrink-0 font-semibold text-brand-700"
                      onClick={resetWardSearch}
                    >
                      Xoá tìm kiếm
                    </button>
                  </div>
                ) : null}
              </div>

              {wardQuery.isLoading ? (
                <WardListSkeleton />
              ) : wardQuery.isError ? (
                <div className="p-4">
                  <ErrorState
                    title="Không thể tải phường/xã"
                    message={errorMessage(
                      wardQuery.error,
                      "Kiểm tra kết nối và thử lại.",
                    )}
                    onRetry={() => void wardQuery.refetch()}
                  />
                </div>
              ) : wards.length === 0 ? (
                <div className="p-4">
                  {wardQ ? (
                    <EmptyState
                      icon={<IconSearch className="h-5 w-5" />}
                      title="Không tìm thấy phường/xã"
                      description={`Không có phường/xã nào thuộc ${selectedProvince.name} khớp từ khoá hiện tại.`}
                      action={
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={resetWardSearch}
                        >
                          Xoá tìm kiếm
                        </button>
                      }
                    />
                  ) : (
                    <EmptyState
                      icon={<IconMapPin className="h-5 w-5" />}
                      title="Chưa có phường/xã"
                      description={`Thêm phường/xã đầu tiên cho ${selectedProvince.name}.`}
                      action={
                        canWrite ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={openCreateWard}
                          >
                            <IconPlus />
                            Thêm phường/xã
                          </button>
                        ) : undefined
                      }
                    />
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-[0.68rem] text-muted">
                    <span>{formatNumber(wards.length)} phường/xã</span>
                    <span className="truncate">
                      Tỉnh/thành #{selectedProvince.code}
                    </span>
                  </div>
                  <ul className="divide-y divide-line border-t border-line">
                    {wards.map((ward) => (
                      <li
                        key={ward.code}
                        className="flex items-start gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-display text-sm font-semibold text-ink">
                              {ward.name}
                            </p>
                            <span className="mono-code rounded bg-surface-muted px-1.5 py-0.5 text-[0.64rem] text-ink-soft">
                              #{ward.code}
                            </span>
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] text-muted">
                            {ward.codename?.trim() ? (
                              <span className="mono-code text-[0.66rem]">
                                {ward.codename}
                              </span>
                            ) : null}
                            {ward.divisionType?.trim() ? (
                              <span>{ward.divisionType}</span>
                            ) : null}
                            {ward.latitude !== null ||
                            ward.longitude !== null ? (
                              <span className="mono-code text-[0.66rem]">
                                {ward.latitude ?? "—"},{" "}
                                {ward.longitude ?? "—"}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        {canWrite ? (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openEditWard(ward)}
                              aria-label={`Sửa ${ward.name}`}
                              title="Sửa phường/xã"
                            >
                              <IconEdit />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openDeleteWard(ward)}
                              aria-label={`Xoá ${ward.name}`}
                              title="Xoá phường/xã"
                            >
                              <IconTrash />
                            </button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : provinceQuery.isLoading ? (
            <WardListSkeleton />
          ) : (
            <div className="p-4">
              {provinces.length === 0 && !provinceQ ? (
                <EmptyState
                  icon={<IconMapPin className="h-5 w-5" />}
                  title="Chưa có địa bàn"
                  description="Thêm tỉnh/thành để bắt đầu quản lý phường/xã."
                />
              ) : (
                <EmptyState
                  icon={<IconMapPin className="h-5 w-5" />}
                  title="Chọn một tỉnh/thành"
                  description="Chọn tỉnh/thành ở cột bên trái để xem danh sách phường/xã."
                />
              )}
            </div>
          )}
        </section>
      </div>

      {provinceDialog ? (
        <ProvinceFormDialog
          mode={provinceDialog.mode}
          province={
            provinceDialog.mode === "edit"
              ? provinceDialog.province
              : undefined
          }
          pending={provincePending}
          error={provinceError}
          onClearError={() => setProvinceError(null)}
          onSubmit={handleProvinceSubmit}
          onClose={closeProvinceDialog}
        />
      ) : null}

      {wardDialog && selectedProvince ? (
        <WardFormDialog
          mode={wardDialog.mode}
          provinceName={selectedProvince.name}
          ward={wardDialog.mode === "edit" ? wardDialog.ward : undefined}
          pending={wardPending}
          error={wardError}
          onClearError={() => setWardError(null)}
          onSubmit={handleWardSubmit}
          onClose={closeWardDialog}
        />
      ) : null}

      <ConfirmDialog
        open={deleteProvince !== null}
        title="Xoá tỉnh/thành?"
        description={
          deleteProvince ? (
            <span>
              Bạn sắp xoá <strong>{deleteProvince.name}</strong> (mã #
              {deleteProvince.code}). Hành động này không thể hoàn tác.
            </span>
          ) : undefined
        }
        confirmLabel="Xoá tỉnh/thành"
        isPending={deletePending}
        error={deleteError}
        onConfirm={handleDeleteProvince}
        onClose={closeDeleteDialogs}
      />

      <ConfirmDialog
        open={deleteWard !== null}
        title="Xoá phường/xã?"
        description={
          deleteWard ? (
            <span>
              Bạn sắp xoá <strong>{deleteWard.name}</strong> (mã #
              {deleteWard.code})
              {selectedProvince
                ? ` thuộc ${selectedProvince.name}`
                : ""}
              . Hành động này không thể hoàn tác.
            </span>
          ) : undefined
        }
        confirmLabel="Xoá phường/xã"
        isPending={deletePending}
        error={deleteError}
        onConfirm={handleDeleteWard}
        onClose={closeDeleteDialogs}
      />
    </div>
  );
}
