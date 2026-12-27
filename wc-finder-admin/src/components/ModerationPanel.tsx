"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { IconAlert, IconShield } from "./icons";
import { ToiletStatusBadge, VerificationStatusBadge } from "./StatusBadge";
import { useToast } from "./ToastProvider";
import { adminFetch, errorMessage } from "@/lib/client";
import {
  TOILET_STATUS_LABELS,
  VERIFICATION_STATUS_LABELS,
} from "@/lib/format";
import type {
  ToiletDetail,
  ToiletStatus,
  ToiletStatusPayload,
  ToiletStatusResponse,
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

export interface ModerationPanelProps {
  toilet: Pick<ToiletDetail, "id" | "status" | "verificationStatus">;
  canModerate: boolean;
  onUpdated: (response: ToiletStatusResponse) => void | Promise<void>;
}

export default function ModerationPanel({
  toilet,
  canModerate,
  onUpdated,
}: ModerationPanelProps) {
  const [status, setStatus] = useState<ToiletStatus>(toilet.status);
  const [verificationStatus, setVerificationStatus] =
    useState<VerificationStatus>(toilet.verificationStatus);
  const [syncedStatus, setSyncedStatus] = useState<ToiletStatus>(toilet.status);
  const [syncedVerification, setSyncedVerification] =
    useState<VerificationStatus>(toilet.verificationStatus);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  if (
    syncedStatus !== toilet.status ||
    syncedVerification !== toilet.verificationStatus
  ) {
    setSyncedStatus(toilet.status);
    setSyncedVerification(toilet.verificationStatus);
    setStatus(toilet.status);
    setVerificationStatus(toilet.verificationStatus);
  }

  const unchanged =
    status === toilet.status &&
    verificationStatus === toilet.verificationStatus;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || unchanged || !canModerate) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const payload: ToiletStatusPayload = {};
      if (status !== toilet.status) {
        payload.status = status;
      }
      if (verificationStatus !== toilet.verificationStatus) {
        payload.verificationStatus = verificationStatus;
      }
      const response = await adminFetch<ToiletStatusResponse>(
        `/api/admin/toilets/${toilet.id}/status`,
        { method: "POST", body: payload },
      );
      await onUpdated(response);
      toast("Đã cập nhật trạng thái kiểm duyệt.", "success");
    } catch (cause) {
      setError(errorMessage(cause, "Không thể cập nhật trạng thái kiểm duyệt."));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="page-kicker">Kiểm duyệt</p>
          <h2 className="panel-title mt-1">Trạng thái hiển thị</h2>
        </div>
        <span
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-muted text-brand-700"
          aria-hidden="true"
        >
          <IconShield className="h-4 w-4" />
        </span>
      </div>

      {canModerate ? (
        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <ToiletStatusBadge status={toilet.status} />
            <VerificationStatusBadge status={toilet.verificationStatus} />
          </div>

          <div>
            <label htmlFor="moderation-status" className="label">
              Trạng thái WC
            </label>
            <select
              id="moderation-status"
              className="select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as ToiletStatus);
                if (error) {
                  setError(null);
                }
              }}
              disabled={pending}
            >
              {STATUS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {TOILET_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
            <p className="hint">Chọn “Đã ẩn” để gỡ WC khỏi bản đồ và ứng dụng.</p>
          </div>

          <div>
            <label htmlFor="moderation-verification" className="label">
              Trạng thái kiểm duyệt
            </label>
            <select
              id="moderation-verification"
              className="select"
              value={verificationStatus}
              onChange={(event) => {
                setVerificationStatus(event.target.value as VerificationStatus);
                if (error) {
                  setError(null);
                }
              }}
              disabled={pending}
            >
              {VERIFICATION_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {VERIFICATION_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
            <p className="hint">
              Đánh dấu “Quản trị xác minh” sau khi đã kiểm tra thực tế.
            </p>
          </div>

          {error ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-coral/25 bg-coral-soft/50 px-3 py-2.5 text-xs leading-relaxed text-[#8f3524]"
            >
              <IconAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          ) : null}

          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={pending || unchanged}
          >
            {pending ? (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                aria-hidden="true"
              />
            ) : (
              <IconShield />
            )}
            {pending ? "Đang cập nhật…" : "Cập nhật trạng thái"}
          </button>
        </form>
      ) : (
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <ToiletStatusBadge status={toilet.status} />
            <VerificationStatusBadge status={toilet.verificationStatus} />
          </div>
          <p className="text-xs leading-relaxed text-muted">
            Bạn không có quyền thay đổi trạng thái kiểm duyệt. Liên hệ quản trị
            viên nếu cần cập nhật.
          </p>
        </div>
      )}
    </section>
  );
}
