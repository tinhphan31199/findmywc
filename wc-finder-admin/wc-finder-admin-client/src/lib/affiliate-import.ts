import type { ImportResult } from "./types";

export const AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const AFFILIATE_IMPORT_MAX_ROWS = 5000;
export const AFFILIATE_IMPORT_ACCEPT =
  ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const AFFILIATE_IMPORT_TEMPLATE_FILENAME =
  "wc-finder-affiliate-products-template.xlsx";
export const AFFILIATE_IMPORT_TEMPLATE_PATH =
  "/api/admin/affiliate/products/import-template";

export const AFFILIATE_IMPORT_COLUMNS = [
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
] as const;

export interface AffiliateImportFileCandidate {
  name: string;
  size: number;
}

export function validateAffiliateImportFile(
  file: AffiliateImportFileCandidate,
): string | null {
  if (!file.name.trim().toLowerCase().endsWith(".xlsx")) {
    return "Chỉ hỗ trợ tệp Excel định dạng .xlsx.";
  }
  if (file.size <= 0) {
    return "Tệp Excel rỗng.";
  }
  if (file.size > AFFILIATE_IMPORT_MAX_FILE_SIZE_BYTES) {
    return "Tệp Excel tối đa 5MB.";
  }
  return null;
}

export function buildAffiliateImportPath(dryRun: boolean): string {
  return `/api/admin/affiliate/products/import?dryRun=${dryRun ? "true" : "false"}`;
}

export function canApplyAffiliateImport(result: ImportResult): boolean {
  return (
    result.errors.length === 0 &&
    result.totalRows > 0 &&
    result.creates + result.updates > 0
  );
}
