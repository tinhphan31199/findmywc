"use client";

import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import StatusBadge from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import {
  IconAlert,
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconInfo,
  IconLock,
  IconRefresh,
  IconUpload,
} from "@/components/icons";
import { adminDownload, adminFetch, errorMessage } from "@/lib/client";
import { formatDateTime, formatNumber } from "@/lib/format";
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_FILE_SIZE_BYTES,
  IMPORT_MAX_ROWS,
  buildExportPath,
  buildImportPath,
  buildOpenSearchSyncPath,
  canApplyImport,
  formatFileSize,
  validateImportFile,
} from "@/lib/import-export";
import { EMPTY_TOILET_FILTERS, hasActiveToiletFilters } from "@/lib/toilets";
import type { ToiletFilterValues } from "@/lib/toilets";
import type {
  Gender,
  ImportError,
  ImportResult,
  OpenSearchSyncResult,
  ToiletStatus,
  ToiletType,
  VerificationStatus,
} from "@/lib/types";

const MAX_FILE_SIZE_LABEL = `${IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB`;

const STATUS_OPTIONS: readonly { value: ToiletStatus; label: string }[] = [
  { value: "ACTIVE", label: "Đang hoạt động" },
  { value: "HIDDEN", label: "Đã ẩn" },
];

const VERIFICATION_OPTIONS: readonly {
  value: VerificationStatus;
  label: string;
}[] = [
  { value: "UNVERIFIED", label: "Chưa xác minh" },
  { value: "COMMUNITY_VERIFIED", label: "Cộng đồng xác minh" },
  { value: "ADMIN_VERIFIED", label: "Quản trị xác minh" },
  { value: "REPORTED", label: "Bị báo cáo" },
  { value: "CLOSED", label: "Đã đóng cửa" },
];

const TOILET_TYPE_OPTIONS: readonly {
  value: ToiletType;
  label: string;
}[] = [
  { value: "PUBLIC", label: "Nhà vệ sinh công cộng" },
  { value: "MALL", label: "Trung tâm thương mại" },
  { value: "RESTAURANT", label: "Nhà hàng" },
  { value: "CAFE", label: "Quán cà phê" },
  { value: "CONVENIENCE_STORE", label: "Cửa hàng tiện lợi" },
  { value: "GAS_STATION", label: "Trạm xăng" },
  { value: "TRANSPORT", label: "Bến xe / nhà ga" },
  { value: "PARK", label: "Công viên" },
  { value: "HOSPITAL", label: "Bệnh viện" },
  { value: "OTHER", label: "Khác" },
];

const GENDER_OPTIONS: readonly { value: Gender; label: string }[] = [
  { value: "MALE", label: "Nam" },
  { value: "FEMALE", label: "Nữ" },
  { value: "UNISEX", label: "Dùng chung" },
];

const HEADER_KICKER = "WC Finder · Dữ liệu";
const HEADER_TITLE = "Nhập, xuất & đồng bộ";
const HEADER_DESCRIPTION =
  "Xuất danh sách WC theo bộ lọc, nhập hàng loạt từ tệp CSV có bước kiểm tra trước và đồng bộ chỉ mục tìm kiếm OpenSearch.";

function Spinner() {
  return (
    <span
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
      aria-hidden="true"
    />
  );
}

function ImportStat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "success" | "info";
}) {
  const toneClass =
    tone === "success"
      ? "text-moss"
      : tone === "info"
        ? "text-brand-700"
        : "text-ink";
  return (
    <div className="rounded-xl border border-line bg-surface-muted/40 px-4 py-3">
      <p className="text-[0.64rem] font-semibold tracking-[0.08em] text-muted uppercase">
        {label}
      </p>
      <p className={`metric-value mt-1 text-2xl ${toneClass}`}>
        {formatNumber(value)}
      </p>
    </div>
  );
}

function ImportErrorsTable({ errors }: { errors: ImportError[] }) {
  const visible = errors.slice(0, 200);
  return (
    <div className="overflow-hidden rounded-xl border border-coral/25">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-coral/20 bg-coral-soft/45 px-4 py-2.5">
        <p className="text-xs font-semibold text-[#8f3524]">
          Lỗi dữ liệu ({formatNumber(errors.length)})
        </p>
        {errors.length > visible.length ? (
          <p className="text-[0.68rem] text-[#8f3524]">
            Hiển thị {formatNumber(visible.length)} lỗi đầu tiên
          </p>
        ) : null}
      </div>
      <div className="table-scroll max-h-80 overflow-y-auto">
        <table className="data-table min-w-[34rem]">
          <thead>
            <tr>
              <th>Dòng</th>
              <th>Trường</th>
              <th>Thông báo</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((error, index) => (
              <tr key={`${error.row}-${error.field ?? "row"}-${index}`}>
                <td>
                  <span className="font-mono text-xs text-ink-soft">
                    {error.row}
                  </span>
                </td>
                <td>
                  <span className="mono-code text-[0.68rem] text-ink-soft">
                    {error.field?.trim() || "—"}
                  </span>
                </td>
                <td>
                  <p className="text-xs leading-relaxed text-ink-soft">
                    {error.message}
                  </p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ImportExportPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canImport = can("import.run");
  const canExport = can("export.run");

  const [filters, setFilters] = useState<ToiletFilterValues>(() => ({
    ...EMPTY_TOILET_FILTERS,
  }));
  const [exporting, setExporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dryRunRequest = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dryRunPending, setDryRunPending] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<ImportResult | null>(null);
  const [dryRunError, setDryRunError] = useState<string | null>(null);
  const [applyPending, setApplyPending] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [appliedResult, setAppliedResult] = useState<ImportResult | null>(null);
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<OpenSearchSyncResult | null>(null);

  const hasActiveFilters = hasActiveToiletFilters(filters);
  const canApply = dryRunResult !== null && canApplyImport(dryRunResult);

  function updateFilter<K extends keyof ToiletFilterValues>(
    key: K,
    value: ToiletFilterValues[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function resetExportFilters() {
    setFilters({ ...EMPTY_TOILET_FILTERS });
  }

  async function runExport() {
    if (exporting) {
      return;
    }
    setExporting(true);
    try {
      const filename = await adminDownload(
        buildExportPath(filters),
        "wc-finder-toilets.csv",
      );
      toast(`Đã tải tệp ${filename}.`, "success");
    } catch (cause) {
      toast(errorMessage(cause, "Không thể xuất CSV. Vui lòng thử lại."), "error");
    } finally {
      setExporting(false);
    }
  }

  function handleExportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runExport();
  }

  async function runDryRun(target: File) {
    dryRunRequest.current += 1;
    const requestId = dryRunRequest.current;
    setDryRunPending(true);
    setDryRunError(null);
    setDryRunResult(null);
    setApplyError(null);
    try {
      const form = new FormData();
      form.append("file", target);
      const result = await adminFetch<ImportResult>(buildImportPath(true), {
        method: "POST",
        body: form,
      });
      if (requestId !== dryRunRequest.current) {
        return;
      }
      setDryRunResult(result);
    } catch (cause) {
      if (requestId !== dryRunRequest.current) {
        return;
      }
      setDryRunError(
        errorMessage(
          cause,
          "Không thể kiểm tra tệp CSV. Vui lòng thử lại.",
        ),
      );
    } finally {
      if (requestId === dryRunRequest.current) {
        setDryRunPending(false);
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    dryRunRequest.current += 1;
    setFile(selected);
    setDryRunResult(null);
    setDryRunError(null);
    setDryRunPending(false);
    setAppliedResult(null);
    setApplyError(null);
    setConfirmOpen(false);
    if (!selected) {
      setFileError(null);
      return;
    }
    const validation = validateImportFile(selected);
    if (validation) {
      setFileError(validation);
      return;
    }
    setFileError(null);
    void runDryRun(selected);
  }

  function handleClearFile() {
    if (dryRunPending || applyPending) {
      return;
    }
    dryRunRequest.current += 1;
    setFile(null);
    setFileError(null);
    setDryRunResult(null);
    setDryRunError(null);
    setDryRunPending(false);
    setAppliedResult(null);
    setApplyError(null);
    setConfirmOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleRetryDryRun() {
    if (!file || fileError || dryRunPending || applyPending) {
      return;
    }
    void runDryRun(file);
  }

  function handleApplyClick() {
    if (
      !file ||
      !dryRunResult ||
      !canApplyImport(dryRunResult) ||
      dryRunPending ||
      applyPending
    ) {
      return;
    }
    setApplyError(null);
    setConfirmOpen(true);
  }

  async function handleConfirmApply() {
    if (!file || !dryRunResult || !canApplyImport(dryRunResult)) {
      return;
    }
    setApplyPending(true);
    setApplyError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await adminFetch<ImportResult>(buildImportPath(false), {
        method: "POST",
        body: form,
      });
      setConfirmOpen(false);
      setAppliedResult(result);
      setFile(null);
      setFileError(null);
      setDryRunResult(null);
      setDryRunError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["toilets"] }),
        queryClient.invalidateQueries({ queryKey: ["toilet"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      toast(
        `Đã nhập CSV: tạo ${formatNumber(result.creates)}, cập nhật ${formatNumber(result.updates)} WC.`,
        "success",
      );
    } catch (cause) {
      setApplyError(
        errorMessage(cause, "Không thể áp dụng nhập CSV. Vui lòng thử lại."),
      );
    } finally {
      setApplyPending(false);
    }
  }

  function handleSyncClick() {
    if (syncPending) {
      return;
    }
    setSyncError(null);
    setSyncConfirmOpen(true);
  }

  async function handleConfirmSync() {
    if (syncPending) {
      return;
    }
    setSyncPending(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const result = await adminFetch<OpenSearchSyncResult>(
        buildOpenSearchSyncPath(),
        { method: "POST" },
      );
      setSyncConfirmOpen(false);
      setSyncResult(result);
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast(
        `Đã đồng bộ ${formatNumber(result.indexed)} WC vào OpenSearch.`,
        "success",
      );
    } catch (cause) {
      setSyncError(
        errorMessage(
          cause,
          "Không thể đồng bộ OpenSearch. Vui lòng thử lại.",
        ),
      );
    } finally {
      setSyncPending(false);
    }
  }

  if (!canImport && !canExport) {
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
          title="Không có quyền nhập hoặc xuất dữ liệu"
          description="Tài khoản của bạn không được phép xuất danh sách WC hoặc nhập dữ liệu từ CSV."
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
      />

      <div className="mt-5 space-y-5">
        {canExport ? (
          <section className="panel overflow-hidden">
            <div className="panel-heading">
              <div>
                <p className="page-kicker">Xuất dữ liệu</p>
                <h2 className="panel-title mt-0.5">Xuất CSV WC</h2>
                <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">
                  Tải danh sách WC theo bộ lọc hiện tại với đầy đủ 26 cột chuẩn
                  để sao lưu hoặc chỉnh sửa hàng loạt.
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-100 bg-brand-100/50 text-brand-700">
                <IconDownload />
              </span>
            </div>

            <form
              onSubmit={handleExportSubmit}
              className="space-y-4 p-4 sm:p-5"
            >
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <div className="sm:col-span-2 xl:col-span-1">
                  <label htmlFor="export-q" className="label">
                    Từ khoá
                  </label>
                  <input
                    id="export-q"
                    type="search"
                    className="input"
                    placeholder="Tên, địa chỉ, phường xã, địa danh…"
                    value={filters.q}
                    onChange={(event) =>
                      updateFilter("q", event.target.value)
                    }
                  />
                </div>

                <div>
                  <label htmlFor="export-status" className="label">
                    Trạng thái WC
                  </label>
                  <select
                    id="export-status"
                    className="select"
                    value={filters.status}
                    onChange={(event) =>
                      updateFilter(
                        "status",
                        event.target.value as ToiletStatus | "",
                      )
                    }
                  >
                    <option value="">Tất cả trạng thái</option>
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="export-verification" className="label">
                    Kiểm duyệt
                  </label>
                  <select
                    id="export-verification"
                    className="select"
                    value={filters.verificationStatus}
                    onChange={(event) =>
                      updateFilter(
                        "verificationStatus",
                        event.target.value as VerificationStatus | "",
                      )
                    }
                  >
                    <option value="">Tất cả kiểm duyệt</option>
                    {VERIFICATION_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="export-type" className="label">
                    Loại WC
                  </label>
                  <select
                    id="export-type"
                    className="select"
                    value={filters.toiletType}
                    onChange={(event) =>
                      updateFilter(
                        "toiletType",
                        event.target.value as ToiletType | "",
                      )
                    }
                  >
                    <option value="">Tất cả loại WC</option>
                    {TOILET_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="export-gender" className="label">
                    Giới tính
                  </label>
                  <select
                    id="export-gender"
                    className="select"
                    value={filters.gender}
                    onChange={(event) =>
                      updateFilter(
                        "gender",
                        event.target.value as Gender | "",
                      )
                    }
                  >
                    <option value="">Tất cả giới tính</option>
                    {GENDER_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-xs text-muted">
                  Tệp xuất dùng UTF-8 kèm BOM để hiển thị đúng tiếng Việt khi
                  mở bằng Excel.
                </p>
                <div className="flex flex-wrap gap-2">
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={resetExportFilters}
                      disabled={exporting}
                    >
                      <IconRefresh />
                      Xoá bộ lọc
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={exporting}
                  >
                    {exporting ? <Spinner /> : <IconDownload />}
                    {exporting ? "Đang xuất…" : "Xuất CSV"}
                  </button>
                </div>
              </div>
            </form>
          </section>
        ) : null}

        {canImport ? (
          <section className="panel overflow-hidden">
            <div className="panel-heading">
              <div>
                <p className="page-kicker">Nhập dữ liệu</p>
                <h2 className="panel-title mt-0.5">Nhập CSV WC</h2>
                <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">
                  Chọn tệp CSV để kiểm tra dữ liệu trước. Hệ thống chỉ ghi thay
                  đổi sau khi bạn xác nhận và tệp không còn lỗi.
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber/25 bg-amber-soft/60 text-[#8a5612]">
                <IconUpload />
              </span>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              {appliedResult ? (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-xl border border-moss/25 bg-moss-soft/50 px-4 py-3"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-moss text-white">
                    <IconCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-semibold text-ink">
                      Đã áp dụng nhập CSV
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                      Đã tạo mới {formatNumber(appliedResult.creates)} WC và cập
                      nhật {formatNumber(appliedResult.updates)} WC từ{" "}
                      {formatNumber(appliedResult.totalRows)} dòng dữ liệu. Danh
                      sách WC và nhật ký kiểm toán đã được làm mới.
                    </p>
                  </div>
                </div>
              ) : null}

              <div>
                <label htmlFor="import-file" className="label">
                  Tệp CSV cần nhập
                </label>
                <input
                  ref={fileInputRef}
                  id="import-file"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  disabled={dryRunPending || applyPending}
                  className="block w-full cursor-pointer rounded-xl border border-dashed border-line-strong bg-surface-muted/35 px-3 py-3 text-sm text-ink-soft transition-colors file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-brand-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
                />
                {file ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1">
                      <IconUpload className="h-3.5 w-3.5 shrink-0 text-brand-700" />
                      <span className="max-w-[18rem] truncate font-medium">
                        {file.name}
                      </span>
                    </span>
                    <span className="text-muted">{formatFileSize(file.size)}</span>
                    <button
                      type="button"
                      className="link-underline font-semibold text-brand-700"
                      onClick={handleClearFile}
                      disabled={dryRunPending || applyPending}
                    >
                      Bỏ chọn
                    </button>
                  </div>
                ) : null}
                {fileError ? (
                  <p role="alert" className="field-error">
                    {fileError}
                  </p>
                ) : (
                  <p className="hint">
                    Chọn tệp CSV mã hoá UTF-8, tối đa {MAX_FILE_SIZE_LABEL} và{" "}
                    {formatNumber(IMPORT_MAX_ROWS)} dòng dữ liệu. Hệ thống tự
                    động kiểm tra tệp ngay sau khi chọn.
                  </p>
                )}
              </div>

              {dryRunPending ? (
                <div
                  role="status"
                  className="flex items-center gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3 text-sm text-ink-soft"
                >
                  <Spinner />
                  <span>Đang kiểm tra tệp CSV, chưa ghi dữ liệu…</span>
                </div>
              ) : null}

              {dryRunError ? (
                <ErrorState
                  title="Không thể kiểm tra tệp CSV"
                  message={dryRunError}
                  onRetry={
                    file && !fileError ? handleRetryDryRun : undefined
                  }
                />
              ) : null}

              {dryRunResult && !dryRunPending ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-ink">
                      Kết quả kiểm tra
                    </h3>
                    {dryRunResult.errors.length > 0 ? (
                      <StatusBadge tone="danger">
                        {formatNumber(dryRunResult.errors.length)} lỗi dữ liệu
                      </StatusBadge>
                    ) : canApply ? (
                      <StatusBadge tone="success">
                        Sẵn sàng áp dụng
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="warn">
                        Không có thay đổi
                      </StatusBadge>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <ImportStat
                      label="Tổng dòng dữ liệu"
                      value={dryRunResult.totalRows}
                    />
                    <ImportStat
                      label="WC sẽ tạo mới"
                      value={dryRunResult.creates}
                      tone="success"
                    />
                    <ImportStat
                      label="WC sẽ cập nhật"
                      value={dryRunResult.updates}
                      tone="info"
                    />
                  </div>

                  {dryRunResult.errors.length > 0 ? (
                    <>
                      <ImportErrorsTable errors={dryRunResult.errors} />
                      <p className="flex items-start gap-2 text-xs leading-relaxed text-[#8f3524]">
                        <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Sửa các lỗi trong tệp CSV rồi chọn lại tệp để kiểm tra
                          lại. Chỉ có thể áp dụng khi tệp không còn lỗi.
                        </span>
                      </p>
                    </>
                  ) : null}

                  {dryRunResult.errors.length === 0 &&
                  dryRunResult.totalRows === 0 ? (
                    <p className="rounded-xl border border-line bg-surface-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-ink-soft">
                      Tệp CSV chỉ có dòng tiêu đề hoặc không có dòng dữ liệu nào
                      để nhập.
                    </p>
                  ) : null}

                  {dryRunResult.errors.length === 0 &&
                  dryRunResult.totalRows > 0 &&
                  !canApply ? (
                    <p className="rounded-xl border border-line bg-surface-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-ink-soft">
                      Không có bản ghi nào cần tạo mới hoặc cập nhật từ tệp này.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-xs text-muted">
                  {dryRunResult
                    ? canApply
                      ? `Sẵn sàng tạo ${formatNumber(dryRunResult.creates)} và cập nhật ${formatNumber(dryRunResult.updates)} WC.`
                      : "Chỉ có thể áp dụng khi tệp không còn lỗi dữ liệu."
                    : "Dữ liệu chỉ được ghi sau khi bạn xác nhận."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleRetryDryRun}
                    disabled={
                      !file ||
                      Boolean(fileError) ||
                      dryRunPending ||
                      applyPending
                    }
                  >
                    <IconRefresh
                      className={dryRunPending ? "animate-spin" : undefined}
                    />
                    {dryRunPending ? "Đang kiểm tra…" : "Kiểm tra lại"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleApplyClick}
                    disabled={!canApply || dryRunPending || applyPending}
                  >
                    {applyPending ? <Spinner /> : <IconUpload />}
                    {applyPending ? "Đang áp dụng…" : "Áp dụng nhập CSV"}
                  </button>
                </div>
              </div>

              <details className="group rounded-xl border border-line bg-surface-muted/35">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-2.5 text-xs font-semibold text-ink-soft [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-2">
                    <IconInfo className="h-4 w-4 text-brand-700" />
                    Cấu trúc tệp CSV (26 cột)
                  </span>
                  <IconChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t border-line px-3.5 py-3">
                  <p className="text-xs leading-relaxed text-muted">
                    Dòng đầu tiên phải là tiêu đề cột. Hỗ trợ tối đa{" "}
                    {formatNumber(IMPORT_MAX_ROWS)} dòng dữ liệu, dung lượng tối
                    đa {MAX_FILE_SIZE_LABEL}, mã hoá UTF-8. Cột{" "}
                    <span className="mono-code">id</span> dùng để cập nhật WC đã
                    có; để trống để tạo mới.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {IMPORT_COLUMNS.map((column) => (
                      <span
                        key={column}
                        className="mono-code rounded-md border border-line bg-surface px-1.5 py-0.5 text-[0.64rem] text-ink-soft"
                      >
                        {column}
                      </span>
                    ))}
                  </div>
                </div>
              </details>
            </div>
          </section>
        ) : null}

        {canImport ? (
          <section className="panel overflow-hidden">
            <div className="panel-heading">
              <div>
                <p className="page-kicker">Tìm kiếm</p>
                <h2 className="panel-title mt-0.5">Đồng bộ OpenSearch</h2>
                <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">
                  Ghi lại toàn bộ WC hiện có vào chỉ mục tìm kiếm, bao gồm
                  phường/xã và địa danh nổi tiếng, để tìm kiếm theo địa điểm
                  như Công viên Tao Đàn luôn trả về đúng các WC xung quanh.
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-moss/25 bg-moss-soft/50 text-moss">
                <IconRefresh />
              </span>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              {syncResult ? (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-xl border border-moss/25 bg-moss-soft/50 px-4 py-3"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-moss text-white">
                    <IconCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-semibold text-ink">
                      Đã đồng bộ OpenSearch
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                      Đã lập chỉ mục {formatNumber(syncResult.indexed)} WC
                      trong {formatNumber(syncResult.batches)} lô lúc{" "}
                      {formatDateTime(syncResult.syncedAt)}. Tìm kiếm theo
                      phường/xã và địa danh đã dùng dữ liệu mới.
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-xs text-muted">
                  Dữ liệu WC gốc trong cơ sở dữ liệu không thay đổi; chỉ nội
                  dung chỉ mục OpenSearch được ghi đè.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleSyncClick}
                  disabled={syncPending}
                >
                  {syncPending ? (
                    <Spinner />
                  ) : (
                    <IconRefresh
                      className={syncPending ? "animate-spin" : undefined}
                    />
                  )}
                  {syncPending ? "Đang đồng bộ…" : "Đồng bộ OpenSearch"}
                </button>
              </div>
            </div>
          </section>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Áp dụng nhập CSV?"
        description={
          dryRunResult ? (
            <span>
              Hệ thống sẽ tạo mới{" "}
              <strong>{formatNumber(dryRunResult.creates)}</strong> WC và cập
              nhật <strong>{formatNumber(dryRunResult.updates)}</strong> WC hiện
              có từ tệp{" "}
              <strong className="break-all">{file?.name ?? "CSV"}</strong>. Dữ
              liệu WC, chỉ mục tìm kiếm và bộ nhớ đệm sẽ được làm mới sau khi
              hoàn tất.
            </span>
          ) : undefined
        }
        confirmLabel="Áp dụng thay đổi"
        cancelLabel="Xem lại"
        tone="primary"
        isPending={applyPending}
        error={applyError}
        onConfirm={handleConfirmApply}
        onClose={() => {
          if (applyPending) {
            return;
          }
          setConfirmOpen(false);
          setApplyError(null);
        }}
      />

      <ConfirmDialog
        open={syncConfirmOpen}
        title="Đồng bộ OpenSearch?"
        description={
          <span>
            Hệ thống sẽ ghi đè toàn bộ WC hiện có vào chỉ mục{" "}
            <strong>toilets</strong>, bao gồm phường/xã và địa danh nổi tiếng.
            Dữ liệu WC gốc không thay đổi, nhưng thao tác này có thể mất vài
            giây với dữ liệu lớn.
          </span>
        }
        confirmLabel="Đồng bộ ngay"
        cancelLabel="Huỷ"
        tone="primary"
        isPending={syncPending}
        error={syncError}
        onConfirm={handleConfirmSync}
        onClose={() => {
          if (syncPending) {
            return;
          }
          setSyncConfirmOpen(false);
          setSyncError(null);
        }}
      />
    </div>
  );
}
