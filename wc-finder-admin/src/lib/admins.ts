import { ROLES, isRole } from "./permissions";
import type { Role } from "./permissions";
import type {
  AdminCreatePayload,
  AdminListItem,
  AdminUpdatePayload,
} from "./types";

export const ADMIN_MIN_PASSWORD_LENGTH = 12;

export const ADMIN_ROLE_OPTIONS: readonly Role[] = [...ROLES];

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  SUPER_ADMIN:
    "Toàn quyền hệ thống, bao gồm quản lý tài khoản quản trị và phân quyền.",
  ADMIN:
    "Quản lý WC, tỉnh/phường, nhập–xuất CSV và xem nhật ký; không quản lý tài khoản quản trị.",
  MODERATOR:
    "Kiểm duyệt WC, ảnh, báo cáo, đánh giá và xem thông tin người dùng.",
  VIEWER:
    "Chỉ xem bảng điều khiển, WC, báo cáo, đánh giá và dữ liệu địa bàn.",
};

export interface AdminCreateFormValues {
  email: string;
  name: string;
  role: Role;
  password: string;
  confirmPassword: string;
}

export interface AdminEditFormValues {
  name: string;
  role: Role;
  isActive: boolean;
}

export interface AdminResetPasswordFormValues {
  password: string;
  confirmPassword: string;
}

export type AdminCreateFormErrors = Partial<
  Record<keyof AdminCreateFormValues, string>
>;
export type AdminEditFormErrors = Partial<
  Record<keyof AdminEditFormValues, string>
>;
export type AdminResetPasswordFormErrors = Partial<
  Record<keyof AdminResetPasswordFormValues, string>
>;

export const EMPTY_ADMIN_CREATE_FORM: AdminCreateFormValues = {
  email: "",
  name: "",
  role: "MODERATOR",
  password: "",
  confirmPassword: "",
};

export const EMPTY_ADMIN_RESET_PASSWORD_FORM: AdminResetPasswordFormValues = {
  password: "",
  confirmPassword: "",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmail(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Vui lòng nhập email.";
  }
  if (trimmed.length > 255 || !EMAIL_PATTERN.test(trimmed)) {
    return "Email không hợp lệ.";
  }
  return null;
}

function validateName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Vui lòng nhập họ tên.";
  }
  if (trimmed.length > 255) {
    return "Họ tên tối đa 255 ký tự.";
  }
  return null;
}

function validateNewPassword(password: string): string | null {
  if (password.length < ADMIN_MIN_PASSWORD_LENGTH) {
    return "Mật khẩu phải có ít nhất 12 ký tự.";
  }
  if (!password.trim()) {
    return "Mật khẩu không được chỉ gồm khoảng trắng.";
  }
  return null;
}

function validateConfirmPassword(
  password: string,
  confirmPassword: string,
): string | null {
  if (confirmPassword !== password) {
    return "Mật khẩu xác nhận không khớp.";
  }
  return null;
}

function validateRole(role: string): string | null {
  return isRole(role) ? null : "Vai trò không hợp lệ.";
}

export function validateAdminCreateForm(
  values: AdminCreateFormValues,
): AdminCreateFormErrors {
  const errors: AdminCreateFormErrors = {};

  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;

  const nameError = validateName(values.name);
  if (nameError) errors.name = nameError;

  const roleError = validateRole(values.role);
  if (roleError) errors.role = roleError;

  const passwordError = validateNewPassword(values.password);
  if (passwordError) errors.password = passwordError;

  const confirmError = validateConfirmPassword(
    values.password,
    values.confirmPassword,
  );
  if (confirmError) errors.confirmPassword = confirmError;

  return errors;
}

export function validateAdminEditForm(
  values: AdminEditFormValues,
): AdminEditFormErrors {
  const errors: AdminEditFormErrors = {};

  const nameError = validateName(values.name);
  if (nameError) errors.name = nameError;

  const roleError = validateRole(values.role);
  if (roleError) errors.role = roleError;

  return errors;
}

export function validateAdminResetPasswordForm(
  values: AdminResetPasswordFormValues,
): AdminResetPasswordFormErrors {
  const errors: AdminResetPasswordFormErrors = {};

  const passwordError = validateNewPassword(values.password);
  if (passwordError) errors.password = passwordError;

  const confirmError = validateConfirmPassword(
    values.password,
    values.confirmPassword,
  );
  if (confirmError) errors.confirmPassword = confirmError;

  return errors;
}

export function adminToEditFormValues(
  admin: Pick<AdminListItem, "name" | "role" | "isActive">,
): AdminEditFormValues {
  return {
    name: admin.name,
    role: admin.role,
    isActive: admin.isActive,
  };
}

export function buildAdminCreatePayload(
  values: AdminCreateFormValues,
): AdminCreatePayload {
  return {
    email: values.email.trim().toLowerCase(),
    name: values.name.trim(),
    password: values.password,
    role: values.role,
  };
}

export function buildAdminUpdatePayload(
  original: AdminEditFormValues,
  values: AdminEditFormValues,
): AdminUpdatePayload | null {
  const payload: AdminUpdatePayload = {};
  const trimmedName = values.name.trim();
  if (trimmedName !== original.name.trim()) {
    payload.name = trimmedName;
  }
  if (values.role !== original.role) {
    payload.role = values.role;
  }
  if (values.isActive !== original.isActive) {
    payload.isActive = values.isActive;
  }
  return Object.keys(payload).length > 0 ? payload : null;
}

export function buildAdminSearchParams(q: string): URLSearchParams {
  const params = new URLSearchParams();
  const trimmed = q.trim();
  if (trimmed) {
    params.set("q", trimmed);
  }
  return params;
}
