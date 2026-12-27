"use client";

import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import Skeleton from "./Skeleton";
import { ReportStatusBadge, ReportTypeBadge } from "./StatusBadge";
import { useToast } from "./ToastProvider";
import {
  IconAlert,
  IconClose,
  IconExternal,
  IconInfo,
  IconRefresh,
  IconScroll,
  IconShield,
} from "./icons";
import { auditNote, formatAuditMetadata } from "@/lib/audit";
import { adminFetch, errorMessage } from "@/lib/client";
import {
  REPORT_STATUS_LABELS,
  TOILET_STATUS_LABELS,
  VERIFICATION_STATUS_LABELS,
  formatDateTime,
  formatNumber,
  shortId,
} from "@/lib/format";
import {
  REPORT_NOTE_MAX_LENGTH,
  REPORT_STATUS_OPTIONS,
  REPORT_TOILET_STATUS_OPTIONS,
  REPORT_VERIFICATION_STATUS_OPTIONS,
  buildReportStatusPayload,
  reportReporterName,
  validateReportNote,
} from "@/lib/reports";
import type {
  AuditLog,
  PagedResult,
  Report,
  ReportStatus,
  ReportStatusUpdatePayload,
  ToiletStatus,
  VerificationStatus,
} from "@/lib/types";

export interface ReportProcessDialogProps {
  report: Report;
  canWrite: boolean;
  canReadAudit: boolean;
  canViewUsers: boolean;
  onProcessed: (report: Report) => void | Promise<void>;
  onClose: () => void;
}

export default function ReportProcessDialog({
  report,
  canWrite,
  canReadAudit,
  canViewUsers,
  onProcessed,
  onClose,
}: ReportProcessDialogProps) {
  const [status, setStatus] = useState<ReportStatus>(report.status);
  const [toiletStatus, setToiletStatus] = useState<ToiletStatus | "">("");
  const [verificationStatus, setVerificationStatus] = useState<
    VerificationStatus | ""
  >("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const statusId = useId();
  const toiletStatusId = useId();
  const verificationStatusId = useId();
  const noteId = useId();
  const noteErrorId = useId();
  const { toast } = useToast();

  const noteError = validateReportNote(note);
  const trimmedNote = note.trim();
  const statusChanged = status !== report.status;
  const extrasChanged = Boolean(toiletStatus || verificationStatus);
  const canSubmit =
    canWrite &&
    !pending &&
    !noteError &&
    (statusChanged || trimmedNote.length > 0 || extrasChanged);

  const historyQuery = useQuery({
    queryKey: ["audit", "entity", "report", report.id],
    queryFn: () =>
      adminFetch<PagedResult<AuditLog>>(
        `/api/admin/audit-logs/entities/report/${encodeURIComponent(report.id)}?page=1&pageSize=20`,
      ),
    enabled: canReadAudit,
  });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !pending) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [pending, onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || pending) {
      return;
    }
    if (noteError) {
      setError(noteError);
      return;
    }
    if (!statusChanged && !trimmedNote && !extrasChanged) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const body: ReportStatusUpdatePayload = buildReportStatusPayload(
        status,
        note,
        {
          toiletStatus: toiletStatus || null,
          verificationStatus: verificationStatus || null,
        },
      );
      const updated = await adminFetch<Report>(
        `/api/admin/reports/${encodeURIComponent(report.id)}`,
        { method: "PATCH", body },
      );
      await onProcessed(updated);
      toast(
        extrasChanged
          ? "Đã cập nhật báo cáo và trạng thái WC."
          : "Đã cập nhật báo cáo.",
        "success",
      );
      onClose();
    } catch (cause) {
      setError(
        errorMessage(cause, "Không thể cập nhật báo cáo. Vui lòng thử lại."),
      );
    } finally {
      setPending(false);
    }
  }

  const history = historyQuery.data;
  const reporter = reportReporterName(report);
  const toiletLabel =
    report.toiletName?.trim() || `WC #${shortId(report.toiletId, 8)}`;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) {
          onClose();
        }
      }}
    >
      <div
        className="modal-card w-[min(100%,44rem)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="page-kicker">Báo cáo cộng đồng</p>
            <h2
              id={titleId}
              className="mt-1 font-display text-lg leading-snug font-semibold text-ink"
            >
              Xử lý báo cáo
            </h2>
            <p id={descriptionId} className="mt-1 text-xs text-muted">
              Mã #{shortId(report.id, 8)} · Gửi lúc{" "}
              {formatDateTime(report.createdAt)}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn shrink-0"
            onClick={onClose}
            disabled={pending}
            aria-label="Đóng hộp thoại"
          >
            <IconClose />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <section className="rounded-xl border border-line bg-surface-muted/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <ReportTypeBadge type={report.type} />
              <ReportStatusBadge status={report.status} />
            </div>
            <dl className="mt-3 grid gap-x-3 gap-y-2.5 text-xs sm:grid-cols-[7rem_minmax(0,1fr)]">
              <dt className="font-semibold text-muted">WC bị báo cáo</dt>
              <dd className="min-w-0">
                <Link
                  href={`/toilets/${report.toiletId}`}
                  className="link-underline inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-800"
                >
                  {toiletLabel}
                  <IconExternal className="h-3 w-3 shrink-0" />
                </Link>
                <p className="mt-0.5 leading-relaxed text-muted">
                  {report.toiletAddress?.trim() || "Chưa có địa chỉ"}
                </p>
              </dd>

              <dt className="font-semibold text-muted">Người gửi</dt>
              <dd className="min-w-0">
                {canViewUsers ? (
                  <Link
                    href={`/users/${report.userId}`}
                    className="link-underline font-medium text-brand-700 hover:text-brand-800"
                  >
                    {reporter}
                  </Link>
                ) : (
                  <span className="font-medium text-ink-soft">{reporter}</span>
                )}
                <p className="mono-code mt-0.5 text-[0.64rem] text-muted">
                  #{shortId(report.userId, 8)}
                </p>
              </dd>

              <dt className="font-semibold text-muted">Nội dung báo cáo</dt>
              <dd className="min-w-0 leading-relaxed break-words whitespace-pre-wrap text-ink-soft">
                {report.comment?.trim() || "Không có mô tả chi tiết."}
              </dd>
            </dl>
          </section>

          {canWrite ? (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor={statusId} className="label">
                  Trạng thái xử lý
                </label>
                <select
                  id={statusId}
                  className="select"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as ReportStatus);
                    if (error) {
                      setError(null);
                    }
                  }}
                  disabled={pending}
                  autoFocus
                >
                  {REPORT_STATUS_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {REPORT_STATUS_LABELS[value]}
                    </option>
                  ))}
                </select>
                <p className="hint">
                  Chọn “Đã xử lý” sau khi đã kiểm tra hoặc khắc phục, “Đã bỏ
                  qua” nếu báo cáo không hợp lệ.
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface-muted/40 p-3.5">
                <p className="text-xs font-semibold text-ink-soft">
                  Cập nhật trạng thái WC{" "}
                  <span className="font-normal text-muted">
                    (không bắt buộc)
                  </span>
                </p>
                <p className="hint mt-0.5">
                  Chọn khi báo cáo cần đổi trạng thái hiển thị hoặc xác minh
                  của WC. Mặc định giữ nguyên.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={toiletStatusId} className="label">
                      Trạng thái WC
                    </label>
                    <select
                      id={toiletStatusId}
                      className="select"
                      value={toiletStatus}
                      onChange={(event) => {
                        setToiletStatus(event.target.value as ToiletStatus | "");
                        if (error) {
                          setError(null);
                        }
                      }}
                      disabled={pending}
                    >
                      <option value="">Giữ nguyên</option>
                      {REPORT_TOILET_STATUS_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          {TOILET_STATUS_LABELS[value]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={verificationStatusId} className="label">
                      Trạng thái xác minh
                    </label>
                    <select
                      id={verificationStatusId}
                      className="select"
                      value={verificationStatus}
                      onChange={(event) => {
                        setVerificationStatus(
                          event.target.value as VerificationStatus | "",
                        );
                        if (error) {
                          setError(null);
                        }
                      }}
                      disabled={pending}
                    >
                      <option value="">Giữ nguyên</option>
                      {REPORT_VERIFICATION_STATUS_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          {VERIFICATION_STATUS_LABELS[value]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-end justify-between gap-3">
                  <label htmlFor={noteId} className="label">
                    Ghi chú xử lý{" "}
                    <span className="font-normal text-muted">
                      (không bắt buộc)
                    </span>
                  </label>
                  <span
                    className={`font-mono text-[0.68rem] ${
                      noteError ? "text-[#a63d2b]" : "text-muted"
                    }`}
                  >
                    {trimmedNote.length}/{REPORT_NOTE_MAX_LENGTH}
                  </span>
                </div>
                <textarea
                  id={noteId}
                  className="textarea"
                  rows={3}
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    if (error) {
                      setError(null);
                    }
                  }}
                  placeholder="Ví dụ: Đã liên hệ đơn vị vận hành và xác nhận WC đang mở."
                  disabled={pending}
                  aria-invalid={noteError ? true : undefined}
                  aria-describedby={noteError ? noteErrorId : undefined}
                />
                {noteError ? (
                  <p id={noteErrorId} className="field-error">
                    {noteError}
                  </p>
                ) : (
                  <p className="hint">
                    Ghi chú được lưu vào lịch sử kiểm duyệt cùng thao tác này,
                    không hiển thị trên ứng dụng.
                  </p>
                )}
              </div>

              {error ? (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-coral/25 bg-coral-soft/50 px-3.5 py-2.5 text-xs leading-relaxed text-[#8f3524]"
                >
                  <IconAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </p>
              ) : null}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                  disabled={pending}
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!canSubmit}
                >
                  {pending ? (
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                      aria-hidden="true"
                    />
                  ) : (
                    <IconShield />
                  )}
                  {pending ? "Đang cập nhật…" : "Lưu xử lý"}
                </button>
              </div>
            </form>
          ) : (
            <>
              <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-muted px-3.5 py-2.5 text-xs leading-relaxed text-muted">
                <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Bạn chỉ có quyền xem báo cáo. Cần quyền xử lý báo cáo để cập
                  nhật trạng thái.
                </span>
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                >
                  Đóng
                </button>
              </div>
            </>
          )}

          {canReadAudit ? (
            <section className="border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <IconScroll
                    className="h-4 w-4 text-brand-700"
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-base font-semibold text-ink">
                    Lịch sử xử lý
                  </h3>
                  {history ? (
                    <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                      {formatNumber(history.total)} thao tác
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void historyQuery.refetch()}
                  disabled={historyQuery.isFetching}
                >
                  <IconRefresh
                    className={historyQuery.isFetching ? "animate-spin" : undefined}
                  />
                  Làm mới
                </button>
              </div>

              <div className="mt-3">
                {historyQuery.isLoading ? (
                  <div
                    role="status"
                    aria-label="Đang tải lịch sử xử lý"
                    className="space-y-2"
                  >
                    <Skeleton className="h-14 w-full" />
                    <Skeleton className="h-14 w-full" />
                  </div>
                ) : null}

                {historyQuery.isError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-coral/25 bg-coral-soft/45 px-3.5 py-2.5"
                  >
                    <p className="text-xs leading-relaxed text-[#8f3524]">
                      {errorMessage(
                        historyQuery.error,
                        "Không thể tải lịch sử xử lý.",
                      )}
                    </p>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void historyQuery.refetch()}
                    >
                      <IconRefresh />
                      Thử lại
                    </button>
                  </div>
                ) : null}

                {!historyQuery.isLoading && !historyQuery.isError && history ? (
                  history.items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line-strong bg-surface-muted/50 px-4 py-5 text-center text-xs text-muted">
                      Chưa có thao tác xử lý nào được ghi nhận.
                    </p>
                  ) : (
                    <ol className="space-y-2">
                      {history.items.map((log) => {
                        const logNote = auditNote(log.metadata);
                        return (
                          <li
                            key={log.id}
                            className="rounded-xl border border-line bg-surface px-3.5 py-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs leading-relaxed font-medium text-ink-soft">
                                  {log.summary?.trim() || log.action}
                                </p>
                                <p className="mt-1 text-[0.68rem] text-muted">
                                  {log.adminEmail?.trim() || "Hệ thống"} ·{" "}
                                  {formatDateTime(log.createdAt)}
                                </p>
                              </div>
                              <span className="mono-code rounded-md bg-surface-muted px-1.5 py-0.5 text-[0.62rem] whitespace-nowrap text-muted">
                                {log.action}
                              </span>
                            </div>
                            {logNote ? (
                              <p className="mt-2 rounded-lg bg-amber-soft/45 px-2.5 py-1.5 text-xs leading-relaxed text-ink-soft">
                                <span className="font-semibold">Ghi chú:</span>{" "}
                                {logNote}
                              </p>
                            ) : null}
                            {log.metadata !== null &&
                            log.metadata !== undefined ? (
                              <details className="mt-2 text-[0.68rem] text-muted">
                                <summary className="cursor-pointer font-medium hover:text-ink-soft">
                                  Chi tiết kỹ thuật
                                </summary>
                                <pre className="mono-code mt-1.5 overflow-x-auto rounded-lg bg-surface-muted p-2 text-[0.65rem] leading-relaxed">
                                  {formatAuditMetadata(log.metadata)}
                                </pre>
                              </details>
                            ) : null}
                          </li>
                        );
                      })}
                    </ol>
                  )
                ) : null}

                {history && history.total > history.items.length ? (
                  <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
                    Hiển thị {formatNumber(history.items.length)} thao tác gần
                    nhất trên tổng {formatNumber(history.total)}. Xem đầy đủ tại
                    trang Nhật ký kiểm toán.
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
