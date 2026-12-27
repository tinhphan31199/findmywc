"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";
import FormModal from "./FormModal";
import { RoleBadge } from "./StatusBadge";
import {
  IconEye,
  IconEyeOff,
  IconInfo,
  IconLock,
  IconPlus,
} from "./icons";
import {
  ADMIN_MIN_PASSWORD_LENGTH,
  ADMIN_ROLE_OPTIONS,
  EMPTY_ADMIN_CREATE_FORM,
  EMPTY_ADMIN_RESET_PASSWORD_FORM,
  ROLE_DESCRIPTIONS,
  adminToEditFormValues,
  buildAdminUpdatePayload,
  validateAdminCreateForm,
  validateAdminEditForm,
  validateAdminResetPasswordForm,
} from "@/lib/admins";
import type {
  AdminCreateFormErrors,
  AdminCreateFormValues,
  AdminEditFormErrors,
  AdminEditFormValues,
  AdminResetPasswordFormErrors,
  AdminResetPasswordFormValues,
} from "@/lib/admins";
import { ROLE_LABELS, formatDate, formatDateTime } from "@/lib/format";
import type { Role } from "@/lib/permissions";
import type { AdminListItem } from "@/lib/types";

function Spinner() {
  return (
    <span
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
      aria-hidden="true"
    />
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} role="alert" className="field-error">
      {message}
    </p>
  );
}

function DialogError({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <p
      role="alert"
      className="rounded-xl border border-coral/25 bg-coral-soft/50 px-3.5 py-2.5 text-sm leading-relaxed text-[#8f3524]"
    >
      {message}
    </p>
  );
}

interface PasswordFieldErrors {
  password?: string;
  confirmPassword?: string;
}

interface PasswordInputsProps {
  password: string;
  confirmPassword: string;
  errors: PasswordFieldErrors;
  show: boolean;
  disabled: boolean;
  autoFocusPassword?: boolean;
  onToggleShow: () => void;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
}

function PasswordInputs({
  password,
  confirmPassword,
  errors,
  show,
  disabled,
  autoFocusPassword = false,
  onToggleShow,
  onPasswordChange,
  onConfirmPasswordChange,
}: PasswordInputsProps) {
  const passwordId = useId();
  const passwordErrorId = useId();
  const confirmId = useId();
  const confirmErrorId = useId();
  const inputType = show ? "text" : "password";

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor={passwordId} className="label">
          Mật khẩu <span className="text-coral">*</span>
        </label>
        <div className="relative">
          <input
            id={passwordId}
            type={inputType}
            className="input pr-11"
            value={password}
            onChange={(event) => onPasswordChange(event.target.value)}
            autoComplete="new-password"
            autoFocus={autoFocusPassword}
            disabled={disabled}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? passwordErrorId : undefined}
          />
          <button
            type="button"
            className="absolute inset-y-1 right-1 flex items-center rounded-lg px-2 text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            onClick={onToggleShow}
            aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            aria-pressed={show}
            disabled={disabled}
          >
            {show ? <IconEyeOff /> : <IconEye />}
          </button>
        </div>
        {errors.password ? (
          <FieldError id={passwordErrorId} message={errors.password} />
        ) : (
          <p className="hint">
            Tối thiểu {ADMIN_MIN_PASSWORD_LENGTH} ký tự.
          </p>
        )}
      </div>

      <div>
        <label htmlFor={confirmId} className="label">
          Xác nhận mật khẩu <span className="text-coral">*</span>
        </label>
        <input
          id={confirmId}
          type={inputType}
          className="input"
          value={confirmPassword}
          onChange={(event) => onConfirmPasswordChange(event.target.value)}
          autoComplete="new-password"
          disabled={disabled}
          aria-invalid={errors.confirmPassword ? true : undefined}
          aria-describedby={errors.confirmPassword ? confirmErrorId : undefined}
        />
        <FieldError id={confirmErrorId} message={errors.confirmPassword} />
      </div>
    </div>
  );
}

export interface AdminCreateDialogProps {
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: AdminCreateFormValues) => void | Promise<void>;
  onClose: () => void;
}

export function AdminCreateDialog({
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: AdminCreateDialogProps) {
  const [values, setValues] = useState<AdminCreateFormValues>(() => ({
    ...EMPTY_ADMIN_CREATE_FORM,
  }));
  const [errors, setErrors] = useState<AdminCreateFormErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const emailId = useId();
  const emailErrorId = useId();
  const nameId = useId();
  const nameErrorId = useId();
  const roleId = useId();
  const roleErrorId = useId();

  function updateField<K extends keyof AdminCreateFormValues>(
    key: K,
    value: AdminCreateFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) {
        return current;
      }
      const next = { ...current };
      delete next[key];
      return next;
    });
    onClearError?.();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const nextErrors = validateAdminCreateForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    await onSubmit(values);
  }

  return (
    <FormModal
      kicker="Quản trị hệ thống"
      title="Thêm quản trị viên"
      description="Tạo tài khoản mới và gán vai trò vận hành. Email đăng nhập phải là duy nhất."
      busy={pending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={emailId} className="label">
              Email <span className="text-coral">*</span>
            </label>
            <input
              id={emailId}
              type="email"
              className="input"
              value={values.email}
              onChange={(event) => updateField("email", event.target.value)}
              placeholder="admin@wcfinder.vn"
              maxLength={255}
              autoComplete="off"
              autoFocus
              disabled={pending}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? emailErrorId : undefined}
            />
            <FieldError id={emailErrorId} message={errors.email} />
          </div>

          <div>
            <label htmlFor={nameId} className="label">
              Họ tên <span className="text-coral">*</span>
            </label>
            <input
              id={nameId}
              type="text"
              className="input"
              value={values.name}
              onChange={(event) => updateField("name", event.target.value)}
              placeholder="Họ và tên quản trị viên"
              maxLength={255}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? nameErrorId : undefined}
            />
            <FieldError id={nameErrorId} message={errors.name} />
          </div>
        </div>

        <div>
          <label htmlFor={roleId} className="label">
            Vai trò <span className="text-coral">*</span>
          </label>
          <select
            id={roleId}
            className="select"
            value={values.role}
            onChange={(event) =>
              updateField("role", event.target.value as Role)
            }
            disabled={pending}
            aria-invalid={errors.role ? true : undefined}
            aria-describedby={errors.role ? roleErrorId : undefined}
          >
            {ADMIN_ROLE_OPTIONS.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          {errors.role ? (
            <FieldError id={roleErrorId} message={errors.role} />
          ) : (
            <p className="hint">{ROLE_DESCRIPTIONS[values.role]}</p>
          )}
        </div>

        <PasswordInputs
          password={values.password}
          confirmPassword={values.confirmPassword}
          errors={errors}
          show={showPassword}
          disabled={pending}
          onToggleShow={() => setShowPassword((current) => !current)}
          onPasswordChange={(value) => updateField("password", value)}
          onConfirmPasswordChange={(value) =>
            updateField("confirmPassword", value)
          }
        />

        <DialogError message={error} />

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={pending}
          >
            Huỷ
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? <Spinner /> : <IconPlus />}
            {pending ? "Đang tạo…" : "Tạo tài khoản"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}

export interface AdminEditDialogProps {
  admin: AdminListItem;
  isSelf: boolean;
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: AdminEditFormValues) => void | Promise<void>;
  onClose: () => void;
}

export function AdminEditDialog({
  admin,
  isSelf,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: AdminEditDialogProps) {
  const [original] = useState<AdminEditFormValues>(() =>
    adminToEditFormValues(admin),
  );
  const [values, setValues] = useState<AdminEditFormValues>(() =>
    adminToEditFormValues(admin),
  );
  const [errors, setErrors] = useState<AdminEditFormErrors>({});
  const nameId = useId();
  const nameErrorId = useId();
  const roleId = useId();
  const roleErrorId = useId();
  const statusId = useId();
  const hasChanges = buildAdminUpdatePayload(original, values) !== null;

  function updateField<K extends keyof AdminEditFormValues>(
    key: K,
    value: AdminEditFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) {
        return current;
      }
      const next = { ...current };
      delete next[key];
      return next;
    });
    onClearError?.();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !hasChanges) {
      return;
    }
    const nextErrors = validateAdminEditForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    await onSubmit(values);
  }

  return (
    <FormModal
      kicker="Quản trị hệ thống"
      title="Sửa quản trị viên"
      description={`Tạo lúc ${formatDate(admin.createdAt)} · Cập nhật gần nhất ${formatDateTime(admin.updatedAt)}`}
      busy={pending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="break-all text-sm font-semibold text-ink">
              {admin.email}
            </p>
            <RoleBadge role={values.role} />
            {isSelf ? (
              <span className="chip chip-info">Tài khoản của bạn</span>
            ) : null}
          </div>
          <p className="mt-1.5 break-all text-[0.68rem] leading-relaxed text-muted">
            Email đăng nhập không thể thay đổi · ID:{" "}
            <span className="mono-code">{admin.id}</span>
          </p>
        </div>

        {isSelf ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-brand-100 bg-brand-100/35 px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
            <IconInfo className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Đây là tài khoản của bạn. Bạn vẫn có thể đổi họ tên, nhưng không
              thể tự vô hiệu hoá hoặc thay đổi vai trò của chính mình.
            </p>
          </div>
        ) : admin.role === "SUPER_ADMIN" && admin.isActive ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-muted/50 px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
            <IconInfo className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Hệ thống không cho phép vô hiệu hoá hoặc hạ quyền Quản trị tối cao
              cuối cùng đang hoạt động.
            </p>
          </div>
        ) : null}

        <div>
          <label htmlFor={nameId} className="label">
            Họ tên <span className="text-coral">*</span>
          </label>
          <input
            id={nameId}
            type="text"
            className="input"
            value={values.name}
            onChange={(event) => updateField("name", event.target.value)}
            placeholder="Họ và tên quản trị viên"
            maxLength={255}
            autoComplete="off"
            autoFocus
            disabled={pending}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? nameErrorId : undefined}
          />
          <FieldError id={nameErrorId} message={errors.name} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={roleId} className="label">
              Vai trò
            </label>
            <select
              id={roleId}
              className="select"
              value={values.role}
              onChange={(event) =>
                updateField("role", event.target.value as Role)
              }
              disabled={isSelf || pending}
              aria-invalid={errors.role ? true : undefined}
              aria-describedby={errors.role ? roleErrorId : undefined}
            >
              {ADMIN_ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
            {errors.role ? (
              <FieldError id={roleErrorId} message={errors.role} />
            ) : (
              <p className="hint">
                {isSelf
                  ? "Không thể tự thay đổi vai trò của chính mình."
                  : ROLE_DESCRIPTIONS[values.role]}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={statusId} className="label">
              Trạng thái tài khoản
            </label>
            <select
              id={statusId}
              className="select"
              value={values.isActive ? "active" : "inactive"}
              onChange={(event) =>
                updateField("isActive", event.target.value === "active")
              }
              disabled={isSelf || pending}
            >
              <option value="active">Đang hoạt động</option>
              <option value="inactive">Đã vô hiệu hoá</option>
            </select>
            <p className="hint">
              {isSelf
                ? "Không thể tự vô hiệu hoá tài khoản của chính mình."
                : values.isActive
                  ? "Tài khoản có thể đăng nhập và sử dụng hệ thống bình thường."
                  : "Khi lưu, mọi phiên đăng nhập hiện tại của tài khoản này sẽ bị thu hồi."}
            </p>
          </div>
        </div>

        <DialogError message={error} />

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
          {!hasChanges ? (
            <p className="text-xs text-muted sm:mr-auto">
              Chưa có thay đổi nào để lưu.
            </p>
          ) : null}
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
            disabled={pending || !hasChanges}
          >
            {pending ? <Spinner /> : null}
            {pending ? "Đang lưu…" : "Lưu thay đổi"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}

export interface AdminResetPasswordDialogProps {
  admin: AdminListItem;
  isSelf: boolean;
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (
    values: AdminResetPasswordFormValues,
  ) => void | Promise<void>;
  onClose: () => void;
}

export function AdminResetPasswordDialog({
  admin,
  isSelf,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: AdminResetPasswordDialogProps) {
  const [values, setValues] = useState<AdminResetPasswordFormValues>(() => ({
    ...EMPTY_ADMIN_RESET_PASSWORD_FORM,
  }));
  const [errors, setErrors] = useState<AdminResetPasswordFormErrors>({});
  const [showPassword, setShowPassword] = useState(false);

  function updatePassword(value: string) {
    setValues((current) => ({ ...current, password: value }));
    setErrors((current) => {
      if (!current.password) {
        return current;
      }
      const next = { ...current };
      delete next.password;
      return next;
    });
    onClearError?.();
  }

  function updateConfirmPassword(value: string) {
    setValues((current) => ({ ...current, confirmPassword: value }));
    setErrors((current) => {
      if (!current.confirmPassword) {
        return current;
      }
      const next = { ...current };
      delete next.confirmPassword;
      return next;
    });
    onClearError?.();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const nextErrors = validateAdminResetPasswordForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    await onSubmit(values);
  }

  return (
    <FormModal
      kicker="Bảo mật tài khoản"
      title="Đặt lại mật khẩu"
      description="Đặt mật khẩu mới cho tài khoản quản trị viên. Mật khẩu hiện tại sẽ ngừng hoạt động."
      busy={pending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="break-all text-sm font-semibold text-ink">
              {admin.email}
            </p>
            <RoleBadge role={admin.role} />
            {isSelf ? (
              <span className="chip chip-info">Tài khoản của bạn</span>
            ) : null}
          </div>
          <p className="mt-1 break-all text-[0.68rem] text-muted">
            ID: <span className="mono-code">{admin.id}</span>
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-amber/25 bg-amber-soft/50 px-3.5 py-3 text-xs leading-relaxed text-[#7a4b10]">
          <IconLock className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Đặt lại mật khẩu sẽ thu hồi toàn bộ phiên đăng nhập hiện tại của
            tài khoản này
            {isSelf ? " (bao gồm phiên hiện tại của bạn)" : ""}. Người dùng cần
            đăng nhập lại bằng mật khẩu mới.
          </p>
        </div>

        <PasswordInputs
          password={values.password}
          confirmPassword={values.confirmPassword}
          errors={errors}
          show={showPassword}
          disabled={pending}
          autoFocusPassword
          onToggleShow={() => setShowPassword((current) => !current)}
          onPasswordChange={updatePassword}
          onConfirmPasswordChange={updateConfirmPassword}
        />

        <DialogError message={error} />

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={pending}
          >
            Huỷ
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? <Spinner /> : <IconLock />}
            {pending ? "Đang đặt lại…" : "Đặt lại mật khẩu"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
