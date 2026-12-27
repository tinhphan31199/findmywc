"use client";

import { useCallback, useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "./AuthProvider";
import { IconClose, IconEye, IconEyeOff, IconLock, IconLogout } from "./icons";
import { RoleBadge } from "./StatusBadge";
import { useToast } from "./ToastProvider";
import { adminFetch, errorMessage } from "@/lib/client";
import type { AdminProfile, ChangePasswordResponse } from "@/lib/types";

interface AccountDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function AccountDialog({ open, onClose }: AccountDialogProps) {
  const { admin, applyAdmin, logout } = useAuth();
  if (!open || !admin) {
    return null;
  }
  return (
    <AccountDialogContent
      admin={admin}
      applyAdmin={applyAdmin}
      logout={logout}
      onClose={onClose}
    />
  );
}

function InlineSpinner() {
  return (
    <span
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
      aria-hidden="true"
    />
  );
}

interface AccountDialogContentProps {
  admin: AdminProfile;
  applyAdmin: (profile: AdminProfile) => void;
  logout: () => Promise<void>;
  onClose: () => void;
}

function AccountDialogContent({
  admin,
  applyAdmin,
  logout,
  onClose,
}: AccountDialogContentProps) {
  const { toast } = useToast();
  const titleId = useId();
  const nameInputId = useId();
  const nameErrorId = useId();
  const currentPasswordId = useId();
  const newPasswordId = useId();
  const confirmPasswordId = useId();
  const passwordErrorId = useId();

  const [name, setName] = useState(admin.name);
  const [namePending, setNamePending] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordPending, setPasswordPending] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [logoutPending, setLogoutPending] = useState(false);

  const busy = namePending || passwordPending || logoutPending;

  const handleClose = useCallback(() => {
    if (!busy) {
      onClose();
    }
  }, [busy, onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        handleClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleClose]);

  const initial = (
    admin.name.trim().charAt(0) ||
    admin.email.trim().charAt(0) ||
    "A"
  ).toUpperCase();

  async function handleNameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Vui lòng nhập họ tên.");
      return;
    }
    if (trimmed.length > 255) {
      setNameError("Họ tên tối đa 255 ký tự.");
      return;
    }
    if (trimmed === admin.name) {
      setNameError("Họ tên chưa thay đổi.");
      return;
    }

    setNamePending(true);
    setNameError(null);
    try {
      const updated = await adminFetch<AdminProfile>("/api/admin/auth/me", {
        method: "PATCH",
        body: { name: trimmed },
      });
      applyAdmin(updated);
      setName(updated.name);
      toast("Đã cập nhật họ tên.", "success");
    } catch (cause) {
      setNameError(errorMessage(cause, "Không thể cập nhật họ tên."));
    } finally {
      setNamePending(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPassword) {
      setPasswordError("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }
    if (newPassword.length < 12) {
      setPasswordError("Mật khẩu mới phải có ít nhất 12 ký tự.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("Mật khẩu mới phải khác mật khẩu hiện tại.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setPasswordPending(true);
    setPasswordError(null);
    try {
      const result = await adminFetch<ChangePasswordResponse>(
        "/api/admin/auth/change-password",
        {
          method: "POST",
          body: { currentPassword, newPassword },
        },
      );
      toast(
        result.message?.trim() || "Đã đổi mật khẩu. Vui lòng đăng nhập lại.",
        "success",
      );
      await logout();
    } catch (cause) {
      setPasswordError(errorMessage(cause, "Không thể đổi mật khẩu."));
      setPasswordPending(false);
    }
  }

  async function handleLogout() {
    setLogoutPending(true);
    try {
      await logout();
    } finally {
      setLogoutPending(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        className="modal-card"
        style={{ width: "min(100%, 38rem)" }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface/95 px-6 py-5 backdrop-blur">
          <div>
            <p className="page-kicker mb-1.5 text-[0.62rem]">Tài khoản quản trị</p>
            <h2
              id={titleId}
              className="font-display text-xl leading-tight font-semibold text-ink"
            >
              Thông tin tài khoản
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn shrink-0"
            onClick={handleClose}
            disabled={busy}
            aria-label="Đóng hộp thoại tài khoản"
          >
            <IconClose />
          </button>
        </div>

        <div className="space-y-5 px-6 py-6">
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface-muted/60 p-4">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-900 font-display text-lg font-semibold text-white"
              aria-hidden="true"
            >
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base font-semibold text-ink">
                {admin.name}
              </p>
              <p className="truncate text-sm text-muted">{admin.email}</p>
            </div>
            <RoleBadge role={admin.role} />
          </div>

          <form
            onSubmit={handleNameSubmit}
            noValidate
            className="rounded-2xl border border-line p-4 sm:p-5"
          >
            <h3 className="font-display text-base font-semibold text-ink">
              Họ tên hiển thị
            </h3>
            <p className="hint mt-0.5">
              Tên này hiển thị bên cạnh thao tác của bạn trong nhật ký.
            </p>
            <div className="mt-3">
              <label htmlFor={nameInputId} className="label">
                Họ tên
              </label>
              <input
                id={nameInputId}
                type="text"
                className="input"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) {
                    setNameError(null);
                  }
                }}
                maxLength={255}
                autoComplete="name"
                autoFocus
                disabled={namePending}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? nameErrorId : undefined}
              />
              {nameError ? (
                <p id={nameErrorId} role="alert" className="field-error">
                  {nameError}
                </p>
              ) : null}
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                className="btn btn-secondary btn-sm"
                disabled={
                  namePending || name.trim().length === 0 || name.trim() === admin.name
                }
              >
                {namePending ? <InlineSpinner /> : null}
                {namePending ? "Đang lưu…" : "Lưu họ tên"}
              </button>
            </div>
          </form>

          <form
            onSubmit={handlePasswordSubmit}
            noValidate
            className="rounded-2xl border border-line p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-ink">
                  Đổi mật khẩu
                </h3>
                <p className="hint mt-0.5">
                  Tối thiểu 12 ký tự. Sau khi đổi, mọi phiên đăng nhập sẽ bị thu hồi.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm shrink-0"
                onClick={() => setShowPasswords((value) => !value)}
                aria-pressed={showPasswords}
              >
                {showPasswords ? <IconEyeOff /> : <IconEye />}
                {showPasswords ? "Ẩn" : "Hiện"}
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor={currentPasswordId} className="label">
                  Mật khẩu hiện tại
                </label>
                <input
                  id={currentPasswordId}
                  type={showPasswords ? "text" : "password"}
                  className="input"
                  value={currentPassword}
                  onChange={(event) => {
                    setCurrentPassword(event.target.value);
                    if (passwordError) {
                      setPasswordError(null);
                    }
                  }}
                  autoComplete="current-password"
                  disabled={passwordPending}
                />
              </div>
              <div>
                <label htmlFor={newPasswordId} className="label">
                  Mật khẩu mới
                </label>
                <input
                  id={newPasswordId}
                  type={showPasswords ? "text" : "password"}
                  className="input"
                  value={newPassword}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    if (passwordError) {
                      setPasswordError(null);
                    }
                  }}
                  autoComplete="new-password"
                  disabled={passwordPending}
                  aria-invalid={passwordError ? true : undefined}
                  aria-describedby={passwordError ? passwordErrorId : undefined}
                />
              </div>
              <div>
                <label htmlFor={confirmPasswordId} className="label">
                  Xác nhận mật khẩu mới
                </label>
                <input
                  id={confirmPasswordId}
                  type={showPasswords ? "text" : "password"}
                  className="input"
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (passwordError) {
                      setPasswordError(null);
                    }
                  }}
                  autoComplete="new-password"
                  disabled={passwordPending}
                  aria-invalid={passwordError ? true : undefined}
                  aria-describedby={passwordError ? passwordErrorId : undefined}
                />
              </div>
            </div>
            {passwordError ? (
              <p id={passwordErrorId} role="alert" className="field-error">
                {passwordError}
              </p>
            ) : null}
            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                className="btn btn-secondary btn-sm"
                disabled={passwordPending}
              >
                {passwordPending ? <InlineSpinner /> : <IconLock />}
                {passwordPending ? "Đang đổi…" : "Đổi mật khẩu"}
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-ink">
                Kết thúc phiên làm việc
              </p>
              <p className="hint mt-0.5">
                Bạn sẽ cần đăng nhập lại để tiếp tục quản trị.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm shrink-0"
              onClick={() => void handleLogout()}
              disabled={busy}
            >
              {logoutPending ? <InlineSpinner /> : <IconLogout />}
              {logoutPending ? "Đang đăng xuất…" : "Đăng xuất"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
