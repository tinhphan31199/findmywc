import { describe, expect, it } from "vitest";
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_FILE_SIZE_BYTES,
  IMPORT_MAX_ROWS,
  buildExportPath,
  buildImportPath,
  buildOpenSearchSyncPath,
  canApplyImport,
  formatFileSize,
  validateImportFile,
} from "../src/lib/import-export";
import { EMPTY_TOILET_FILTERS } from "../src/lib/toilets";
import type { ImportResult } from "../src/lib/types";

const VALID_RESULT: ImportResult = {
  totalRows: 3,
  creates: 1,
  updates: 2,
  errors: [],
};

describe("import/export helpers", () => {
  it("validates CSV file presence and size", () => {
    expect(IMPORT_MAX_FILE_SIZE_BYTES).toBe(5 * 1024 * 1024);
    expect(IMPORT_MAX_ROWS).toBe(10000);

    expect(validateImportFile({ name: "empty.csv", size: 0 })).toBe(
      "Tệp CSV rỗng.",
    );
    expect(
      validateImportFile({ name: "big.csv", size: IMPORT_MAX_FILE_SIZE_BYTES + 1 }),
    ).toBe("Tệp CSV tối đa 5MB.");
    expect(
      validateImportFile({ name: "ok.csv", size: IMPORT_MAX_FILE_SIZE_BYTES }),
    ).toBeNull();
  });

  it("builds export and import request paths", () => {
    expect(buildExportPath(EMPTY_TOILET_FILTERS)).toBe(
      "/api/admin/toilets/export",
    );
    expect(
      buildExportPath({
        q: "  Bến Thành ",
        status: "ACTIVE",
        verificationStatus: "",
        toiletType: "MALL",
        gender: "",
      }),
    ).toBe(
      "/api/admin/toilets/export?q=B%E1%BA%BFn+Th%C3%A0nh&status=ACTIVE&toiletType=MALL",
    );
    expect(buildImportPath(true)).toBe(
      "/api/admin/toilets/import?dryRun=true",
    );
    expect(buildImportPath(false)).toBe(
      "/api/admin/toilets/import?dryRun=false",
    );
    expect(buildOpenSearchSyncPath()).toBe(
      "/api/admin/toilets/reindex",
    );
  });

  it("allows apply only for a non-empty valid import plan", () => {
    expect(canApplyImport(VALID_RESULT)).toBe(true);
    expect(
      canApplyImport({
        ...VALID_RESULT,
        errors: [{ row: 2, field: "latitude", message: "Thiếu vĩ độ." }],
      }),
    ).toBe(false);
    expect(
      canApplyImport({ totalRows: 0, creates: 0, updates: 0, errors: [] }),
    ).toBe(false);
    expect(
      canApplyImport({ totalRows: 2, creates: 0, updates: 0, errors: [] }),
    ).toBe(false);
    expect(canApplyImport({ totalRows: 1, creates: 1, updates: 0, errors: [] })).toBe(
      true,
    );
    expect(canApplyImport({ totalRows: 1, creates: 0, updates: 1, errors: [] })).toBe(
      true,
    );
  });

  it("formats file sizes with Vietnamese decimal separator", () => {
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toBe("1,5 KB");
    expect(formatFileSize(IMPORT_MAX_FILE_SIZE_BYTES)).toBe("5 MB");
    expect(formatFileSize(1258291)).toBe("1,2 MB");
  });

  it("exposes the 27-column import header used by the backend", () => {
    expect(IMPORT_COLUMNS).toHaveLength(27);
    expect(IMPORT_COLUMNS.join(",")).toBe(
      "id,name,latitude,longitude,address,ward,landmarks,content,toilet_type,gender,is_free,is_open_24h,opening_hours,opening_time,closing_time,wheelchair,baby_changing,bidet,shower,has_parking,source,source_id,status,verification_status,rating,cleanliness_score,review_count",
    );
  });
});
