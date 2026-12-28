"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import ErrorState from "./ErrorState";
import FormModal from "./FormModal";
import StatusBadge from "./StatusBadge";
import {
  IconAlert,
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconInfo,
  IconRefresh,
  IconUpload,
} from "./icons";
import {
  AFFILIATE_IMPORT_ACCEPT,
  AFFILIATE_IMPORT_COLUMNS,
  AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES,
  AFFILIATE_IMPORT_MAX_ROWS,
  buildAffiliateImportPath,
  canApplyAffiliateImport,
  validateAffiliateImportFile,
} from "@/lib/affiliate-import";
import { adminFetch, errorMessage } from "@/lib/client";
import { formatNumber } from "@/lib/format";
import { formatFileSize } from "@/lib/import-export";
import type { ImportError, ImportResult } from "@/lib/types";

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
      <div className="table-scroll max-h-72 overflow-y-auto">
        <table className="data-table min-w-[34rem]">
          <thead>
            <tr>
              <th>Dòng</th>
              <th>Cột</th>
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

export interface AffiliateExcelImportDialogProps {
  templatePending: boolean;
  onDownloadTemplate: () => void | Promise<void>;
  onImported: (result: ImportResult) => void;
  onClose: () => void;
}

export default function AffiliateExcelImportDialog({
  templatePending,
  onDownloadTemplate,
  onImported,
  onClose,
}: AffiliateExcelImportDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dryRunPending, setDryRunPending] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<ImportResult | null>(null);
  const [dryRunError, setDryRunError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [applyPending, setApplyPending] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const requestRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const busy = dryRunPending || applyPending;
  const canApply =
    dryRunResult !== null && canApplyAffiliateImport(dryRunResult);

  useEffect(
    () => () => {
      requestRef.current += 1;
    },
    [],
  );

  async function runDryRun(target: File) {
    requestRef.current += 1;
    const requestId = requestRef.current;
    setDryRunPending(true);
    setDryRunError(null);
    setDryRunResult(null);
    setApplyError(null);
    setConfirming(false);
    try {
      const form = new FormData();
      form.append("file", target);
      const result = await adminFetch<ImportResult>(
        buildAffiliateImportPath(true),
        { method: "POST", body: form },
      );
      if (requestId !== requestRef.current) {
        return;
      }
      setDryRunResult(result);
    } catch (cause) {
      if (requestId !== requestRef.current) {
        return;
      }
      setDryRunError(
        errorMessage(cause, "Không thể kiểm tra tệp Excel. Vui lòng thử lại."),
      );
    } finally {
      if (requestId === requestRef.current) {
        setDryRunPending(false);
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    requestRef.current += 1;
    setFile(selected);
    setFileError(null);
    setDryRunResult(null);
    setDryRunError(null);
    setDryRunPending(false);
    setApplyError(null);
    setConfirming(false);
    if (!selected) {
      return;
    }
    const validation = validateAffiliateImportFile(selected);
    if (validation) {
      setFileError(validation);
      return;
    }
    void runDryRun(selected);
  }

  function handleClearFile() {
    if (busy) {
      return;
    }
    requestRef.current += 1;
    setFile(null);
    setFileError(null);
    setDryRunResult(null);
    setDryRunError(null);
    setDryRunPending(false);
    setApplyError(null);
    setConfirming(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleRetryDryRun() {
    if (!file || fileError || busy) {
      return;
    }
    void runDryRun(file);
  }

  function handleRequestApply() {
    if (!file || !dryRunResult || !canApply || busy) {
      return;
    }
    setApplyError(null);
    setConfirming(true);
  }

  async function handleConfirmApply() {
    if (!file || !dryRunResult || !canApply || busy) {
      return;
    }
    setApplyPending(true);
    setApplyError(null);
    let result: ImportResult;
    try {
      const form = new FormData();
      form.append("file", file);
      result = await adminFetch<ImportResult>(buildAffiliateImportPath(false), {
        method: "POST",
        body: form,
      });
    } catch (cause) {
      setApplyPending(false);
      setConfirming(false);
      setApplyError(
        errorMessage(cause, "Không thể nhập tệp Excel. Vui lòng thử lại."),
      );
      return;
    }
    setApplyPending(false);
    setConfirming(false);
    onImported(result);
  }

  function handleClose() {
    if (busy) {
      return;
    }
    if (confirming) {
      setConfirming(false);
      return;
    }
    onClose();
  }

  return (
    <FormModal
      kicker="Góc tiện ích · Excel"
      title="Nhập sản phẩm từ Excel"
      description="Chọn tệp .xlsx theo mẫu để kiểm tra dữ liệu trước khi ghi vào hệ thống."
      busy={busy}
      widthClass="w-[min(100%,52rem)]"
      onClose={handleClose}
    >
      <div className="space-y-4">
        <section className="flex flex-col gap-3 rounded-xl border border-line bg-paper/45 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">
              Mẫu Excel 4 sheet
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Điền dữ liệu trên sheet <strong>Sản phẩm</strong>. Tệp mẫu kèm
              sheet <strong>Hướng dẫn</strong>,{" "}
              <strong>Danh mục và NCC</strong> và{" "}
              <strong>Sản phẩm hiện có</strong> theo dữ liệu hiện tại.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm shrink-0"
            onClick={() => void onDownloadTemplate()}
            disabled={templatePending || applyPending}
          >
            {templatePending ? <Spinner /> : <IconDownload />}
            {templatePending ? "Đang xuất mẫu…" : "Xuất mẫu Excel"}
          </button>
        </section>

        <div>
          <label htmlFor="affiliate-excel-file" className="label">
            Tệp Excel cần nhập
          </label>
          <input
            ref={fileInputRef}
            id="affiliate-excel-file"
            type="file"
            accept={AFFILIATE_IMPORT_ACCEPT}
            onChange={handleFileChange}
            disabled={busy}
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
                disabled={busy}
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
              Tệp .xlsx tối đa{" "}
              {formatFileSize(AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES)} và{" "}
              {formatNumber(AFFILIATE_IMPORT_MAX_ROWS)} dòng dữ liệu. Hệ thống
              tự động kiểm tra tệp ngay sau khi chọn.
            </p>
          )}
        </div>

        {dryRunPending ? (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3 text-sm text-ink-soft"
          >
            <Spinner />
            <span>Đang kiểm tra tệp Excel, chưa ghi dữ liệu…</span>
          </div>
        ) : null}

        {dryRunError ? (
          <ErrorState
            title="Không thể kiểm tra tệp Excel"
            message={dryRunError}
            onRetry={file && !fileError ? handleRetryDryRun : undefined}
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
                <StatusBadge tone="success">Sẵn sàng nhập</StatusBadge>
              ) : (
                <StatusBadge tone="warn">Không có thay đổi</StatusBadge>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <ImportStat
                label="Tổng dòng dữ liệu"
                value={dryRunResult.totalRows}
              />
              <ImportStat
                label="Sản phẩm sẽ tạo mới"
                value={dryRunResult.creates}
                tone="success"
              />
              <ImportStat
                label="Sản phẩm sẽ cập nhật"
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
                    Sửa các lỗi trong tệp Excel rồi chọn lại tệp để kiểm tra
                    lại. Chỉ có thể nhập khi tệp không còn lỗi.
                  </span>
                </p>
              </>
            ) : null}

            {dryRunResult.errors.length === 0 &&
            dryRunResult.totalRows === 0 ? (
              <p className="rounded-xl border border-line bg-surface-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-ink-soft">
                Tệp Excel chỉ có dòng tiêu đề hoặc không có dòng dữ liệu nào để
                nhập.
              </p>
            ) : null}

            {dryRunResult.errors.length === 0 &&
            dryRunResult.totalRows > 0 &&
            !canApply ? (
              <p className="rounded-xl border border-line bg-surface-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-ink-soft">
                Không có sản phẩm nào cần tạo mới hoặc cập nhật từ tệp này.
              </p>
            ) : null}
          </div>
        ) : null}

        {confirming && canApply && dryRunResult ? (
          <div
            role="alert"
            className="rounded-xl border border-amber/35 bg-amber-soft/45 px-4 py-3"
          >
            <p className="text-sm font-semibold text-ink">
              Xác nhận ghi dữ liệu vào hệ thống?
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
              Sẽ tạo mới {formatNumber(dryRunResult.creates)} sản phẩm và cập
              nhật {formatNumber(dryRunResult.updates)} sản phẩm từ{" "}
              {formatNumber(dryRunResult.totalRows)} dòng dữ liệu. Thao tác được
              ghi vào nhật ký quản trị.
            </p>
          </div>
        ) : null}

        {applyError ? (
          <p
            role="alert"
            className="rounded-xl border border-coral/25 bg-coral-soft/50 px-3.5 py-2.5 text-sm leading-relaxed text-[#8f3524]"
          >
            {applyError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-muted">
            {applyPending
              ? "Đang ghi dữ liệu vào hệ thống…"
              : confirming && canApply && dryRunResult
                ? `Xác nhận tạo ${formatNumber(dryRunResult.creates)} và cập nhật ${formatNumber(dryRunResult.updates)} sản phẩm.`
                : canApply && dryRunResult
                  ? `Sẵn sàng tạo ${formatNumber(dryRunResult.creates)} và cập nhật ${formatNumber(dryRunResult.updates)} sản phẩm.`
                  : "Dữ liệu chỉ được ghi sau khi bạn xác nhận."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClose}
              disabled={busy}
            >
              Đóng
            </button>
            {confirming ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirming(false)}
                  disabled={applyPending}
                >
                  Quay lại
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleConfirmApply()}
                  disabled={applyPending || !canApply}
                >
                  {applyPending ? <Spinner /> : <IconCheck />}
                  {applyPending ? "Đang nhập…" : "Xác nhận nhập"}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRetryDryRun}
                  disabled={!file || Boolean(fileError) || busy}
                >
                  <IconRefresh
                    className={dryRunPending ? "animate-spin" : undefined}
                  />
                  {dryRunPending ? "Đang kiểm tra…" : "Kiểm tra lại"}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleRequestApply}
                  disabled={!canApply || busy}
                >
                  <IconUpload />
                  Nhập sản phẩm
                </button>
              </>
            )}
          </div>
        </div>

        <details className="group rounded-xl border border-line bg-surface-muted/35">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-2.5 text-xs font-semibold text-ink-soft [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-2">
              <IconInfo className="h-4 w-4 text-brand-700" />
              Cấu trúc tệp Excel (20 cột)
            </span>
            <IconChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t border-line px-3.5 py-3">
            <p className="text-xs leading-relaxed text-muted">
              Mỗi dòng trên sheet <strong>Sản phẩm</strong> là một sản phẩm.
              Cột có dấu * là bắt buộc. Để trống cột ID để tạo mới; dán ID từ
              sheet <strong>Sản phẩm hiện có</strong> để cập nhật. Hỗ trợ tối đa{" "}
              {formatNumber(AFFILIATE_IMPORT_MAX_ROWS)} dòng dữ liệu và{" "}
              {formatFileSize(AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES)}.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {AFFILIATE_IMPORT_COLUMNS.map((column) => (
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
    </FormModal>
  );
}
