import { describe, expect, it } from "vitest";
import {
  AUDIT_PAGE_SIZE,
  EMPTY_AUDIT_FILTERS,
  auditActionTone,
  auditEntityHref,
  auditEntityLabel,
  auditNote,
  buildAuditSearchParams,
  formatAuditMetadata,
  hasActiveAuditFilters,
  validateAuditAdminUserId,
} from "../src/lib/audit";

describe("audit helpers", () => {
  it("extracts trimmed note strings from object metadata", () => {
    expect(auditNote({ note: "  Đã kiểm tra  " })).toBe("Đã kiểm tra");
    expect(auditNote({ note: "   " })).toBeNull();
    expect(auditNote({ note: 123 })).toBeNull();
    expect(auditNote(["note"])).toBeNull();
    expect(auditNote(null)).toBeNull();
  });

  it("formats audit metadata for display", () => {
    expect(formatAuditMetadata(null)).toBe("—");
    expect(formatAuditMetadata("raw")).toBe("raw");
    expect(formatAuditMetadata({ before: "OPEN", after: "RESOLVED" })).toBe(
      '{\n  "before": "OPEN",\n  "after": "RESOLVED"\n}',
    );
  });

  it("builds trimmed audit filter params with optional paging", () => {
    expect(AUDIT_PAGE_SIZE).toBe(20);
    expect(buildAuditSearchParams(EMPTY_AUDIT_FILTERS).toString()).toBe("");
    const params = buildAuditSearchParams(
      {
        q: "  toilet ",
        action: " toilet.update ",
        entityType: "toilet",
        entityId: " 123 ",
        adminUserId:
          " 550e8400-e29b-41d4-a716-446655440000 ",
      },
      { page: 2, pageSize: 20 },
    );
    expect(params.toString()).toBe(
      "q=toilet&action=toilet.update&entityType=toilet&entityId=123&adminUserId=550e8400-e29b-41d4-a716-446655440000&page=2&pageSize=20",
    );
  });

  it("detects active audit filters", () => {
    expect(hasActiveAuditFilters(EMPTY_AUDIT_FILTERS)).toBe(false);
    expect(
      hasActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, q: "   " }),
    ).toBe(false);
    expect(
      hasActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, entityId: "abc" }),
    ).toBe(true);
    expect(
      hasActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, adminUserId: "x" }),
    ).toBe(true);
  });

  it("validates the admin user filter as a UUID", () => {
    expect(validateAuditAdminUserId("")).toBeNull();
    expect(validateAuditAdminUserId("   ")).toBeNull();
    expect(
      validateAuditAdminUserId(" 550e8400-e29b-41d4-a716-446655440000 "),
    ).toBeNull();
    expect(validateAuditAdminUserId("abc")).toBe("Admin không hợp lệ.");
    expect(validateAuditAdminUserId("550e8400e29b41d4a716446655440000")).toBe(
      "Admin không hợp lệ.",
    );
  });

  it("maps entity labels and links", () => {
    expect(auditEntityLabel("toilet")).toBe("WC");
    expect(auditEntityLabel("ward")).toBe("Phường/xã");
    expect(auditEntityLabel("import")).toBe("Nhập CSV");
    expect(auditEntityLabel("search_index")).toBe("Chỉ mục tìm kiếm");
    expect(auditEntityLabel("session")).toBe("Phiên đăng nhập");
    expect(auditEntityLabel("custom")).toBe("custom");
    expect(auditEntityLabel("")).toBe("—");

    expect(
      auditEntityHref("toilet", "550e8400-e29b-41d4-a716-446655440000"),
    ).toBe("/toilets/550e8400-e29b-41d4-a716-446655440000");
    expect(auditEntityHref("report", "550e8400-e29b-41d4-a716-446655440000")).toBeNull();
    expect(auditEntityHref("toilet", null)).toBeNull();
    expect(auditEntityHref("toilet", "  ")).toBeNull();
  });

  it("assigns badge tones to audit actions", () => {
    expect(auditActionTone("toilet.delete")).toBe("danger");
    expect(auditActionTone("admin.reset_password")).toBe("danger");
    expect(auditActionTone("session.revoke")).toBe("danger");
    expect(auditActionTone("session.revoke_all")).toBe("danger");
    expect(auditActionTone("toilet.create")).toBe("success");
    expect(auditActionTone("toilet.import")).toBe("success");
    expect(auditActionTone("toilet.reindex")).toBe("success");
    expect(auditActionTone("photo.status")).toBe("warn");
    expect(auditActionTone("toilet.update")).toBe("info");
    expect(auditActionTone("auth.login")).toBe("neutral");
    expect(auditActionTone("")).toBe("neutral");
  });
});
