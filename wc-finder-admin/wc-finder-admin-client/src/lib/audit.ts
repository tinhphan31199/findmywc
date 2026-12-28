export interface AuditFilterValues {
  q: string;
  action: string;
  entityType: string;
  entityId: string;
  adminUserId: string;
}

export const EMPTY_AUDIT_FILTERS: AuditFilterValues = {
  q: "",
  action: "",
  entityType: "",
  entityId: "",
  adminUserId: "",
};

export const AUDIT_PAGE_SIZE = 20;

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  toilet: "WC",
  report: "Báo cáo",
  review: "Đánh giá",
  province: "Tỉnh/thành",
  ward: "Phường/xã",
  admin: "Quản trị viên",
  session: "Phiên đăng nhập",
  import: "Nhập CSV",
  search_index: "Chỉ mục tìm kiếm",
};

export const AUDIT_ENTITY_OPTIONS = [
  { value: "toilet", label: "WC" },
  { value: "report", label: "Báo cáo" },
  { value: "review", label: "Đánh giá" },
  { value: "province", label: "Tỉnh/thành" },
  { value: "ward", label: "Phường/xã" },
  { value: "admin", label: "Quản trị viên" },
  { value: "session", label: "Phiên đăng nhập" },
  { value: "import", label: "Nhập CSV" },
  { value: "search_index", label: "Chỉ mục tìm kiếm" },
] as const;

export const AUDIT_ACTION_SUGGESTIONS = [
  "auth.login",
  "auth.logout",
  "auth.update_profile",
  "auth.change_password",
  "toilet.create",
  "toilet.update",
  "toilet.status",
  "toilet.delete",
  "toilet.import",
  "toilet.reindex",
  "photo.upload",
  "photo.status",
  "report.status",
  "review.delete",
  "province.create",
  "province.update",
  "province.delete",
  "ward.create",
  "ward.update",
  "ward.delete",
  "admin.create",
  "admin.update",
  "admin.reset_password",
  "session.revoke",
  "session.revoke_all",
] as const;

export type AuditActionTone =
  | "neutral"
  | "success"
  | "warn"
  | "danger"
  | "info";

export interface AuditPaging {
  page: number;
  pageSize: number;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function auditNote(metadata: unknown): string | null {
  if (
    typeof metadata !== "object" ||
    metadata === null ||
    Array.isArray(metadata)
  ) {
    return null;
  }
  const note = (metadata as Record<string, unknown>).note;
  if (typeof note !== "string") {
    return null;
  }
  const trimmed = note.trim();
  return trimmed || null;
}

export function formatAuditMetadata(metadata: unknown): string {
  if (metadata === null || metadata === undefined) {
    return "—";
  }
  if (typeof metadata === "string") {
    return metadata;
  }
  try {
    return JSON.stringify(metadata, null, 2);
  } catch {
    return String(metadata);
  }
}

export function buildAuditSearchParams(
  filters: AuditFilterValues,
  paging?: AuditPaging,
): URLSearchParams {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) params.set("q", q);
  const action = filters.action.trim();
  if (action) params.set("action", action);
  const entityType = filters.entityType.trim();
  if (entityType) params.set("entityType", entityType);
  const entityId = filters.entityId.trim();
  if (entityId) params.set("entityId", entityId);
  const adminUserId = filters.adminUserId.trim();
  if (adminUserId) params.set("adminUserId", adminUserId);
  if (paging) {
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params;
}

export function hasActiveAuditFilters(filters: AuditFilterValues): boolean {
  return Boolean(
    filters.q.trim() ||
      filters.action.trim() ||
      filters.entityType.trim() ||
      filters.entityId.trim() ||
      filters.adminUserId.trim(),
  );
}

export function validateAuditAdminUserId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return UUID_PATTERN.test(trimmed) ? null : "Admin không hợp lệ.";
}

export function auditEntityLabel(entityType: string): string {
  const trimmed = entityType.trim();
  if (!trimmed) {
    return "—";
  }
  return AUDIT_ENTITY_LABELS[trimmed.toLowerCase()] ?? trimmed;
}

export function auditEntityHref(
  entityType: string,
  entityId: string | null,
): string | null {
  const type = entityType.trim().toLowerCase();
  const id = entityId?.trim();
  if (!id) {
    return null;
  }
  if (type === "toilet") {
    return `/toilets/${encodeURIComponent(id)}`;
  }
  return null;
}

export function auditActionTone(action: string): AuditActionTone {
  const normalized = action.trim().toLowerCase();
  if (!normalized) {
    return "neutral";
  }
  if (
    normalized.endsWith(".delete") ||
    normalized.includes("reset_password") ||
    normalized.endsWith(".revoke") ||
    normalized.endsWith(".revoke_all")
  ) {
    return "danger";
  }
  if (
    normalized.endsWith(".create") ||
    normalized.endsWith(".import") ||
    normalized.endsWith(".reindex")
  ) {
    return "success";
  }
  if (normalized.endsWith(".status")) {
    return "warn";
  }
  if (
    normalized.endsWith(".update") ||
    normalized.endsWith(".change_password") ||
    normalized.endsWith(".update_profile")
  ) {
    return "info";
  }
  return "neutral";
}
