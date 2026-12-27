import { describe, expect, it } from "vitest";
import {
  formatCoordinate,
  formatDate,
  formatDateTime,
  formatNumber,
  genderLabel,
  photoStatusLabel,
  reportStatusLabel,
  reportTypeLabel,
  roleLabel,
  shortId,
  toiletStatusLabel,
  toiletTypeLabel,
  verificationStatusLabel,
} from "../src/lib/format";

describe("date and number formatting", () => {
  it("formats timestamps in Vietnam time, treating naive API dates as UTC", () => {
    expect(formatDateTime("2026-12-27T07:05:00Z")).toBe("27/12/2026 14:05");
    expect(formatDateTime("2026-12-27T07:05:00")).toBe("27/12/2026 14:05");
    expect(formatDateTime("2026-12-27T14:05:00+07:00")).toBe("27/12/2026 14:05");
    expect(formatDateTime("2026-12-27T20:00:00Z")).toBe("28/12/2026 03:00");
  });

  it("formats date-only values and handles missing or invalid input", () => {
    expect(formatDate("2026-12-27T20:00:00Z")).toBe("28/12/2026");
    expect(formatDate(null)).toBe("—");
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("not-a-date")).toBe("—");
  });

  it("formats coordinates, counts, and short IDs", () => {
    expect(formatCoordinate(21.028511)).toBe("21.028511");
    expect(formatCoordinate(21.0285)).toBe("21.028500");
    expect(formatCoordinate(0)).toBe("0.000000");
    expect(formatCoordinate(null)).toBe("—");
    expect(formatNumber(12345)).toBe("12.345");
    expect(formatNumber(null)).toBe("—");
    expect(shortId("12345678-aaaa-bbbb-cccc-1234567890ab")).toBe("12345678");
    expect(shortId(null)).toBe("—");
  });
});

describe("Vietnamese status labels", () => {
  it("maps roles", () => {
    expect(roleLabel("SUPER_ADMIN")).toBe("Quản trị tối cao");
    expect(roleLabel("ADMIN")).toBe("Quản trị viên");
    expect(roleLabel("MODERATOR")).toBe("Kiểm duyệt viên");
    expect(roleLabel("VIEWER")).toBe("Người xem");
    expect(roleLabel(null)).toBe("—");
    expect(roleLabel("CUSTOM")).toBe("CUSTOM");
  });

  it("maps toilet, verification, and photo statuses", () => {
    expect(toiletStatusLabel("ACTIVE")).toBe("Đang hoạt động");
    expect(toiletStatusLabel("HIDDEN")).toBe("Đã ẩn");
    expect(verificationStatusLabel("UNVERIFIED")).toBe("Chưa xác minh");
    expect(verificationStatusLabel("COMMUNITY_VERIFIED")).toBe("Cộng đồng xác minh");
    expect(verificationStatusLabel("ADMIN_VERIFIED")).toBe("Quản trị xác minh");
    expect(verificationStatusLabel("REPORTED")).toBe("Bị báo cáo");
    expect(verificationStatusLabel("CLOSED")).toBe("Đã đóng cửa");
    expect(photoStatusLabel("ACTIVE")).toBe("Đang hiển thị");
    expect(photoStatusLabel("HIDDEN")).toBe("Đã ẩn");
    expect(photoStatusLabel("DELETED")).toBe("Đã xoá");
  });

  it("maps report statuses, report types, toilet types, and genders", () => {
    expect(reportStatusLabel("OPEN")).toBe("Chờ xử lý");
    expect(reportStatusLabel("RESOLVED")).toBe("Đã xử lý");
    expect(reportStatusLabel("DISMISSED")).toBe("Đã bỏ qua");
    expect(reportTypeLabel("CLOSED")).toBe("Đã đóng cửa");
    expect(reportTypeLabel("WRONG_LOCATION")).toBe("Sai vị trí");
    expect(reportTypeLabel("WRONG_INFORMATION")).toBe("Sai thông tin");
    expect(reportTypeLabel("NO_TOILET")).toBe("Không có nhà vệ sinh");
    expect(reportTypeLabel("DIRTY")).toBe("Không sạch sẽ");
    expect(reportTypeLabel("NOT_ACCESSIBLE")).toBe("Không tiếp cận được");
    expect(reportTypeLabel("DUPLICATE")).toBe("Trùng lặp");
    expect(reportTypeLabel("OTHER")).toBe("Khác");
    expect(toiletTypeLabel("PUBLIC")).toBe("Nhà vệ sinh công cộng");
    expect(toiletTypeLabel("MALL")).toBe("Trung tâm thương mại");
    expect(toiletTypeLabel("CONVENIENCE_STORE")).toBe("Cửa hàng tiện lợi");
    expect(toiletTypeLabel("TRANSPORT")).toBe("Bến xe / nhà ga");
    expect(genderLabel("MALE")).toBe("Nam");
    expect(genderLabel("FEMALE")).toBe("Nữ");
    expect(genderLabel("UNISEX")).toBe("Dùng chung");
  });
});
