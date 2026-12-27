import { describe, expect, it } from "vitest";
import {
  EMPTY_REPORT_FILTERS,
  REPORT_NOTE_MAX_LENGTH,
  buildReportSearchParams,
  buildReportStatusPayload,
  hasActiveReportFilters,
  reportReporterName,
  validateReportNote,
} from "../src/lib/reports";
import {
  EMPTY_REVIEW_FILTERS,
  buildReviewSearchParams,
  hasActiveReviewFilters,
  reviewAuthorName,
} from "../src/lib/reviews";
import {
  buildUserSearchParams,
  userDisplayName,
} from "../src/lib/users";

describe("report helpers", () => {
  it("omits empty filters, trims fields, and appends paging", () => {
    const params = buildReportSearchParams(
      {
        ...EMPTY_REPORT_FILTERS,
        q: "  Bến Thành  ",
        status: "OPEN",
        type: "DIRTY",
        toiletId: "  123e4567-e89b-12d3-a456-426614174000  ",
      },
      { page: 2, pageSize: 20 },
    );
    expect(params.toString()).toBe(
      "q=B%E1%BA%BFn+Th%C3%A0nh&status=OPEN&type=DIRTY&toiletId=123e4567-e89b-12d3-a456-426614174000&page=2&pageSize=20",
    );
  });

  it("detects active report filters and builds update payloads", () => {
    expect(hasActiveReportFilters(EMPTY_REPORT_FILTERS)).toBe(false);
    expect(
      hasActiveReportFilters({ ...EMPTY_REPORT_FILTERS, q: "   " }),
    ).toBe(false);
    expect(
      hasActiveReportFilters({ ...EMPTY_REPORT_FILTERS, toiletId: "abc" }),
    ).toBe(true);

    expect(buildReportStatusPayload("RESOLVED", "  Đã dọn dẹp  ")).toEqual({
      status: "RESOLVED",
      note: "Đã dọn dẹp",
    });
    expect(buildReportStatusPayload("DISMISSED", "   ")).toEqual({
      status: "DISMISSED",
    });
    expect(buildReportStatusPayload("OPEN", "")).toEqual({ status: "OPEN" });
    expect(
      buildReportStatusPayload("RESOLVED", "  Đã xử lý  ", {
        toiletStatus: "HIDDEN",
        verificationStatus: "CLOSED",
      }),
    ).toEqual({
      status: "RESOLVED",
      note: "Đã xử lý",
      toiletStatus: "HIDDEN",
      verificationStatus: "CLOSED",
    });
    expect(
      buildReportStatusPayload("OPEN", "   ", {
        toiletStatus: null,
        verificationStatus: null,
      }),
    ).toEqual({ status: "OPEN" });
  });

  it("validates report note length and resolves reporter names", () => {
    const limit = "a".repeat(REPORT_NOTE_MAX_LENGTH);
    expect(validateReportNote(limit)).toBeNull();
    expect(validateReportNote(`${limit}b`)).toBe(
      `Ghi chú tối đa ${REPORT_NOTE_MAX_LENGTH} ký tự.`,
    );
    expect(reportReporterName({ userName: "  Lan  ", userId: "1234567890" })).toBe(
      "Lan",
    );
    expect(reportReporterName({ userName: null, userId: "1234567890" })).toBe(
      "Người dùng #12345678",
    );
  });
});

describe("review helpers", () => {
  it("omits empty filters, trims fields, and appends paging", () => {
    const params = buildReviewSearchParams(
      {
        ...EMPTY_REVIEW_FILTERS,
        q: "  sạch  ",
        rating: "5",
        toiletId: "  abc  ",
      },
      { page: 1, pageSize: 20 },
    );
    expect(params.toString()).toBe(
      "q=s%E1%BA%A1ch&rating=5&toiletId=abc&page=1&pageSize=20",
    );
    expect(
      buildReviewSearchParams({ ...EMPTY_REVIEW_FILTERS, q: "   " }).toString(),
    ).toBe("");
  });

  it("detects active review filters and resolves author names", () => {
    expect(hasActiveReviewFilters(EMPTY_REVIEW_FILTERS)).toBe(false);
    expect(
      hasActiveReviewFilters({ ...EMPTY_REVIEW_FILTERS, rating: "3" }),
    ).toBe(true);
    expect(
      reviewAuthorName({ userName: "  Minh  ", userId: "abcdef123456" }),
    ).toBe("Minh");
    expect(reviewAuthorName({ userName: " ", userId: "abcdef123456" })).toBe(
      "Người dùng #abcdef12",
    );
  });
});

describe("user helpers", () => {
  it("builds trimmed user search params with optional paging", () => {
    expect(
      buildUserSearchParams("   tinh@example.com  ", {
        page: 3,
        pageSize: 20,
      }).toString(),
    ).toBe("q=tinh%40example.com&page=3&pageSize=20");
    expect(buildUserSearchParams("   ").toString()).toBe("");
    expect(buildUserSearchParams("abc").toString()).toBe("q=abc");
  });

  it("resolves user display names with fallbacks", () => {
    expect(
      userDisplayName({
        id: "1234567890",
        name: "  Tịnh  ",
        email: "tinh@example.com",
      }),
    ).toBe("Tịnh");
    expect(
      userDisplayName({
        id: "1234567890",
        name: "  ",
        email: "tinh@example.com",
      }),
    ).toBe("tinh@example.com");
    expect(
      userDisplayName({ id: "1234567890", name: null, email: "" }),
    ).toBe("Người dùng #12345678");
  });
});
