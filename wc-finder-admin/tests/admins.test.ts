import { describe, expect, it } from "vitest";
import {
  ADMIN_MIN_PASSWORD_LENGTH,
  ADMIN_ROLE_OPTIONS,
  EMPTY_ADMIN_CREATE_FORM,
  EMPTY_ADMIN_RESET_PASSWORD_FORM,
  ROLE_DESCRIPTIONS,
  adminToEditFormValues,
  buildAdminCreatePayload,
  buildAdminSearchParams,
  buildAdminUpdatePayload,
  validateAdminCreateForm,
  validateAdminEditForm,
  validateAdminResetPasswordForm,
} from "../src/lib/admins";
import type { AdminListItem } from "../src/lib/types";

const SAMPLE_ADMIN: AdminListItem = {
  id: "0b5a5b2f-7d35-4a9e-9d3e-3f8a1a111111",
  email: "ops@wcfinder.vn",
  name: "Nguyễn Vận Hành",
  role: "ADMIN",
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  lastLoginAt: null,
};

describe("admin account helpers", () => {
  it("exposes role options and descriptions", () => {
    expect(ADMIN_MIN_PASSWORD_LENGTH).toBe(12);
    expect(ADMIN_ROLE_OPTIONS).toEqual([
      "SUPER_ADMIN",
      "ADMIN",
      "MODERATOR",
      "VIEWER",
    ]);
    for (const role of ADMIN_ROLE_OPTIONS) {
      expect(ROLE_DESCRIPTIONS[role].length).toBeGreaterThan(10);
    }
  });

  it("validates the create-admin form", () => {
    const errors = validateAdminCreateForm(EMPTY_ADMIN_CREATE_FORM);
    expect(errors.email).toBe("Vui lòng nhập email.");
    expect(errors.name).toBe("Vui lòng nhập họ tên.");
    expect(errors.password).toBe("Mật khẩu phải có ít nhất 12 ký tự.");

    expect(
      validateAdminCreateForm({
        ...EMPTY_ADMIN_CREATE_FORM,
        email: "not-an-email",
        name: "A",
        password: "a".repeat(12),
        confirmPassword: "a".repeat(12),
      }).email,
    ).toBe("Email không hợp lệ.");

    expect(
      validateAdminCreateForm({
        ...EMPTY_ADMIN_CREATE_FORM,
        email: "ops@wcfinder.vn",
        name: "x".repeat(256),
        password: "a".repeat(12),
        confirmPassword: "a".repeat(12),
      }).name,
    ).toBe("Họ tên tối đa 255 ký tự.");

    expect(
      validateAdminCreateForm({
        ...EMPTY_ADMIN_CREATE_FORM,
        email: "ops@wcfinder.vn",
        name: "Ops",
        password: " ".repeat(12),
        confirmPassword: " ".repeat(12),
      }).password,
    ).toBe("Mật khẩu không được chỉ gồm khoảng trắng.");

    expect(
      validateAdminCreateForm({
        ...EMPTY_ADMIN_CREATE_FORM,
        email: "ops@wcfinder.vn",
        name: "Ops",
        password: "a".repeat(12),
        confirmPassword: "a".repeat(11),
      }).confirmPassword,
    ).toBe("Mật khẩu xác nhận không khớp.");

    expect(
      validateAdminCreateForm({
        ...EMPTY_ADMIN_CREATE_FORM,
        email: "ops@wcfinder.vn",
        name: "Ops",
        password: "a".repeat(12),
        confirmPassword: "a".repeat(12),
        role: "OWNER" as never,
      }).role,
    ).toBe("Vai trò không hợp lệ.");

    expect(
      validateAdminCreateForm({
        email: "  OPS@WCFinder.vn ",
        name: " Ops ",
        role: "SUPER_ADMIN",
        password: "a".repeat(12),
        confirmPassword: "a".repeat(12),
      }),
    ).toEqual({});
  });

  it("builds create payload with normalized email/name and raw password", () => {
    expect(
      buildAdminCreatePayload({
        email: "  OPS@WCFinder.vn ",
        name: "  Nguyễn Ops ",
        role: "MODERATOR",
        password: "  secret pass  ",
        confirmPassword: "  secret pass  ",
      }),
    ).toEqual({
      email: "ops@wcfinder.vn",
      name: "Nguyễn Ops",
      role: "MODERATOR",
      password: "  secret pass  ",
    });
  });

  it("converts admin to edit values and diffs updates", () => {
    const original = adminToEditFormValues(SAMPLE_ADMIN);
    expect(original).toEqual({
      name: "Nguyễn Vận Hành",
      role: "ADMIN",
      isActive: true,
    });

    expect(buildAdminUpdatePayload(original, { ...original })).toBeNull();
    expect(
      buildAdminUpdatePayload(original, {
        ...original,
        name: "  Nguyễn Vận Hành  ",
      }),
    ).toBeNull();
    expect(
      buildAdminUpdatePayload(original, {
        name: "Tên mới",
        role: "MODERATOR",
        isActive: false,
      }),
    ).toEqual({
      name: "Tên mới",
      role: "MODERATOR",
      isActive: false,
    });
    expect(
      buildAdminUpdatePayload(original, { ...original, isActive: false }),
    ).toEqual({ isActive: false });
    expect(buildAdminUpdatePayload(original, { ...original, role: "VIEWER" })).toEqual({
      role: "VIEWER",
    });
  });

  it("validates edit form and reset-password form", () => {
    expect(
      validateAdminEditForm({ name: "   ", role: "ADMIN", isActive: true }).name,
    ).toBe("Vui lòng nhập họ tên.");
    expect(
      validateAdminEditForm({
        name: "x".repeat(256),
        role: "ADMIN",
        isActive: true,
      }).name,
    ).toBe("Họ tên tối đa 255 ký tự.");
    expect(
      validateAdminEditForm({
        name: "Ops",
        role: "INVALID" as never,
        isActive: true,
      }).role,
    ).toBe("Vai trò không hợp lệ.");
    expect(
      validateAdminEditForm({ name: "Ops", role: "ADMIN", isActive: true }),
    ).toEqual({});

    const resetEmpty = validateAdminResetPasswordForm(
      EMPTY_ADMIN_RESET_PASSWORD_FORM,
    );
    expect(resetEmpty.password).toBe("Mật khẩu phải có ít nhất 12 ký tự.");
    expect(
      validateAdminResetPasswordForm({
        password: "a".repeat(12),
        confirmPassword: "b".repeat(12),
      }).confirmPassword,
    ).toBe("Mật khẩu xác nhận không khớp.");
    expect(
      validateAdminResetPasswordForm({
        password: "a".repeat(12),
        confirmPassword: "a".repeat(12),
      }),
    ).toEqual({});
  });

  it("builds trimmed admin search params", () => {
    expect(buildAdminSearchParams("  ops@wcfinder.vn ").toString()).toBe(
      "q=ops%40wcfinder.vn",
    );
    expect(buildAdminSearchParams("   ").toString()).toBe("");
  });
});
