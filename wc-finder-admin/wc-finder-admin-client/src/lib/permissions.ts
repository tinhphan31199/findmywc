export const ROLES = ["SUPER_ADMIN", "ADMIN", "MODERATOR", "VIEWER"] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "dashboard.read",
  "toilets.read",
  "toilets.write",
  "toilets.delete",
  "toilets.moderate",
  "parkings.read",
  "parkings.write",
  "parkings.delete",
  "affiliate.read",
  "affiliate.write",
  "affiliate.delete",
  "photos.moderate",
  "reports.read",
  "reports.write",
  "reviews.read",
  "reviews.delete",
  "users.read",
  "sessions.manage",
  "provinces.read",
  "provinces.write",
  "import.run",
  "export.run",
  "admins.manage",
  "audit.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSIONS_BY_ROLE: Record<Role, readonly Permission[]> = {
  SUPER_ADMIN: [...PERMISSIONS],
  ADMIN: [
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
    "sessions.manage",
    "toilets.write",
    "toilets.delete",
    "parkings.write",
    "parkings.delete",
    "affiliate.write",
    "affiliate.delete",
    "provinces.write",
    "import.run",
    "export.run",
    "audit.read",
  ],
  MODERATOR: [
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
  ],
  VIEWER: [
    "dashboard.read",
    "toilets.read",
    "parkings.read",
    "affiliate.read",
    "reports.read",
    "reviews.read",
    "provinces.read",
  ],
};

const ROLE_PERMISSION_SETS: Record<Role, ReadonlySet<Permission>> = {
  SUPER_ADMIN: new Set(PERMISSIONS_BY_ROLE.SUPER_ADMIN),
  ADMIN: new Set(PERMISSIONS_BY_ROLE.ADMIN),
  MODERATOR: new Set(PERMISSIONS_BY_ROLE.MODERATOR),
  VIEWER: new Set(PERMISSIONS_BY_ROLE.VIEWER),
};

export function isRole(value: string | null | undefined): value is Role {
  return (
    value !== null &&
    value !== undefined &&
    (ROLES as readonly string[]).includes(value)
  );
}

export function permissionsForRole(role: string | null | undefined): readonly Permission[] {
  return isRole(role) ? PERMISSIONS_BY_ROLE[role] : [];
}

export function hasPermission(
  role: string | null | undefined,
  permission: Permission,
): boolean {
  return isRole(role) && ROLE_PERMISSION_SETS[role].has(permission);
}

export function hasAnyPermission(
  role: string | null | undefined,
  permissions: readonly Permission[],
): boolean {
  return permissions.some((permission) => hasPermission(role, permission));
}
