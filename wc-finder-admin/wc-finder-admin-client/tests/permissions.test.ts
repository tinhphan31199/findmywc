import { describe, expect, it } from "vitest";
import {
  PERMISSIONS,
  PERMISSIONS_BY_ROLE,
  ROLES,
  hasAnyPermission,
  hasPermission,
  permissionsForRole,
} from "../src/lib/permissions";

describe("admin permission matrix", () => {
  it("defines all four roles and twenty-four permissions", () => {
    expect(ROLES).toEqual(["SUPER_ADMIN", "ADMIN", "MODERATOR", "VIEWER"]);
    expect(PERMISSIONS).toHaveLength(24);
    expect(new Set(PERMISSIONS).size).toBe(24);
  });

  it("grants SUPER_ADMIN every permission", () => {
    expect(PERMISSIONS_BY_ROLE.SUPER_ADMIN).toEqual(PERMISSIONS);
    expect(hasPermission("SUPER_ADMIN", "admins.manage")).toBe(true);
    expect(hasPermission("SUPER_ADMIN", "audit.read")).toBe(true);
  });

  it("grants ADMIN everything except admin management", () => {
    expect(PERMISSIONS_BY_ROLE.ADMIN).toHaveLength(23);
    expect(hasPermission("ADMIN", "toilets.write")).toBe(true);
    expect(hasPermission("ADMIN", "toilets.delete")).toBe(true);
    expect(hasPermission("ADMIN", "parkings.write")).toBe(true);
    expect(hasPermission("ADMIN", "parkings.delete")).toBe(true);
    expect(hasPermission("ADMIN", "affiliate.read")).toBe(true);
    expect(hasPermission("ADMIN", "affiliate.write")).toBe(true);
    expect(hasPermission("ADMIN", "affiliate.delete")).toBe(true);
    expect(hasPermission("ADMIN", "provinces.write")).toBe(true);
    expect(hasPermission("ADMIN", "import.run")).toBe(true);
    expect(hasPermission("ADMIN", "export.run")).toBe(true);
    expect(hasPermission("ADMIN", "audit.read")).toBe(true);
    expect(hasPermission("ADMIN", "sessions.manage")).toBe(true);
    expect(hasPermission("ADMIN", "admins.manage")).toBe(false);
  });

  it("grants MODERATOR moderation capabilities without destructive catalog writes", () => {
    expect(PERMISSIONS_BY_ROLE.MODERATOR).toEqual([
      "dashboard.read",
      "toilets.read",
      "parkings.read",
      "affiliate.read",
      "reports.read",
      "reviews.read",
      "provinces.read",
      "toilets.moderate",
      "photos.moderate",
      "reports.write",
      "reviews.delete",
      "users.read",
    ]);
    expect(hasPermission("MODERATOR", "photos.moderate")).toBe(true);
    expect(hasPermission("MODERATOR", "reports.write")).toBe(true);
    expect(hasPermission("MODERATOR", "reviews.delete")).toBe(true);
    expect(hasPermission("MODERATOR", "users.read")).toBe(true);
    expect(hasPermission("MODERATOR", "parkings.read")).toBe(true);
    expect(hasPermission("MODERATOR", "parkings.write")).toBe(false);
    expect(hasPermission("MODERATOR", "parkings.delete")).toBe(false);
    expect(hasPermission("MODERATOR", "affiliate.read")).toBe(true);
    expect(hasPermission("MODERATOR", "affiliate.write")).toBe(false);
    expect(hasPermission("MODERATOR", "affiliate.delete")).toBe(false);
    expect(hasPermission("MODERATOR", "sessions.manage")).toBe(false);
    expect(hasPermission("MODERATOR", "toilets.write")).toBe(false);
    expect(hasPermission("MODERATOR", "toilets.delete")).toBe(false);
    expect(hasPermission("MODERATOR", "provinces.write")).toBe(false);
    expect(hasPermission("MODERATOR", "import.run")).toBe(false);
    expect(hasPermission("MODERATOR", "export.run")).toBe(false);
    expect(hasPermission("MODERATOR", "audit.read")).toBe(false);
    expect(hasPermission("MODERATOR", "admins.manage")).toBe(false);
  });

  it("grants VIEWER read-only permissions only", () => {
    expect(PERMISSIONS_BY_ROLE.VIEWER).toEqual([
      "dashboard.read",
      "toilets.read",
      "parkings.read",
      "affiliate.read",
      "reports.read",
      "reviews.read",
      "provinces.read",
    ]);
    expect(PERMISSIONS_BY_ROLE.VIEWER.every((permission) => permission.endsWith(".read"))).toBe(
      true,
    );
    expect(hasPermission("VIEWER", "toilets.moderate")).toBe(false);
    expect(hasPermission("VIEWER", "reports.write")).toBe(false);
  });

  it("handles unknown roles, helper lookup, and any-permission checks", () => {
    expect(permissionsForRole("UNKNOWN")).toEqual([]);
    expect(permissionsForRole(undefined)).toEqual([]);
    expect(hasPermission("UNKNOWN", "dashboard.read")).toBe(false);
    expect(hasAnyPermission("MODERATOR", ["admins.manage", "toilets.moderate"])).toBe(true);
    expect(hasAnyPermission("VIEWER", ["toilets.write", "admins.manage"])).toBe(false);
    expect(hasAnyPermission("VIEWER", [])).toBe(false);
  });
});
