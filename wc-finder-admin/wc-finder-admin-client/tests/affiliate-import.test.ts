import { describe, expect, it } from "vitest";
import {
  AFFILIATE_IMPORT_ACCEPT,
  AFFILIATE_IMPORT_COLUMNS,
  AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES,
  AFFILIATE_IMPORT_MAX_ROWS,
  AFFILIATE_IMPORT_TEMPLATE_FILENAME,
  AFFILIATE_IMPORT_TEMPLATE_PATH,
  buildAffiliateImportPath,
  canApplyAffiliateImport,
  validateAffiliateImportFile,
} from "../src/lib/affiliate-import";
import type { ImportResult } from "../src/lib/types";

const VALID_RESULT: ImportResult = {
  totalRows: 3,
  creates: 1,
  updates: 2,
  errors: [],
};

describe("affiliate Excel import helpers", () => {
  it("exposes template and limit constants matching the backend", () => {
    expect(AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES).toBe(5 * 1024 * 1024);
    expect(AFFILIATE_IMPORT_MAX_ROWS).toBe(5000);
    expect(AFFILIATE_IMPORT_TEMPLATE_FILENAME).toBe(
      "wc-finder-affiliate-products-template.xlsx",
    );
    expect(AFFILIATE_IMPORT_TEMPLATE_PATH).toBe(
      "/api/admin/affiliate/products/import-template",
    );
    expect(AFFILIATE_IMPORT_ACCEPT).toContain(".xlsx");
    expect(AFFILIATE_IMPORT_ACCEPT).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });

  it("validates the Excel extension, emptiness and file size", () => {
    expect(
      validateAffiliateImportFile({ name: "san-pham.csv", size: 1024 }),
    ).toBe("Chỉ hỗ trợ tệp Excel định dạng .xlsx.");
    expect(
      validateAffiliateImportFile({ name: "san-pham.xlsx.csv", size: 1024 }),
    ).toBe("Chỉ hỗ trợ tệp Excel định dạng .xlsx.");
    expect(
      validateAffiliateImportFile({ name: "san-pham.xlsx", size: 0 }),
    ).toBe("Tệp Excel rỗng.");
    expect(
      validateAffiliateImportFile({
        name: "san-pham.xlsx",
        size: AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES + 1,
      }),
    ).toBe("Tệp Excel tối đa 5MB.");
    expect(
      validateAffiliateImportFile({
        name: "san-pham.xlsx",
        size: AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES,
      }),
    ).toBeNull();
    expect(
      validateAffiliateImportFile({
        name: "SAN-PHAM.XLSX",
        size: 1024,
      }),
    ).toBeNull();
  });

  it("builds dry-run and apply paths", () => {
    expect(buildAffiliateImportPath(true)).toBe(
      "/api/admin/affiliate/products/import?dryRun=true",
    );
    expect(buildAffiliateImportPath(false)).toBe(
      "/api/admin/affiliate/products/import?dryRun=false",
    );
  });

  it("allows apply only for a non-empty valid import plan", () => {
    expect(canApplyAffiliateImport(VALID_RESULT)).toBe(true);
    expect(
      canApplyAffiliateImport({
        ...VALID_RESULT,
        errors: [
          {
            row: 2,
            field: "Tên sản phẩm",
            message: "Tên sản phẩm không được để trống.",
          },
        ],
      }),
    ).toBe(false);
    expect(
      canApplyAffiliateImport({
        totalRows: 0,
        creates: 0,
        updates: 0,
        errors: [],
      }),
    ).toBe(false);
    expect(
      canApplyAffiliateImport({
        totalRows: 2,
        creates: 0,
        updates: 0,
        errors: [],
      }),
    ).toBe(false);
    expect(
      canApplyAffiliateImport({
        totalRows: 1,
        creates: 1,
        updates: 0,
        errors: [],
      }),
    ).toBe(true);
    expect(
      canApplyAffiliateImport({
        totalRows: 1,
        creates: 0,
        updates: 1,
        errors: [],
      }),
    ).toBe(true);
  });

  it("lists the 20 Excel columns in template order", () => {
    expect(AFFILIATE_IMPORT_COLUMNS).toHaveLength(20);
    expect(AFFILIATE_IMPORT_COLUMNS).toEqual([
      "ID",
      "Danh mục *",
      "Nhà cung cấp *",
      "Tên sản phẩm *",
      "Slug",
      "Mô tả ngắn *",
      "Mô tả chi tiết",
      "Ảnh minh hoạ",
      "URL ảnh",
      "Liên kết tiếp thị *",
      "Giá gốc (₫)",
      "Giá bán (₫)",
      "Hoa hồng (%)",
      "Lý do gợi ý *",
      "Nhãn nút",
      "Nổi bật",
      "Thứ tự hiển thị",
      "Trạng thái",
      "Bắt đầu",
      "Kết thúc",
    ]);
    expect(
      AFFILIATE_IMPORT_COLUMNS.filter((column) => column.endsWith(" *")),
    ).toHaveLength(6);
  });
});
