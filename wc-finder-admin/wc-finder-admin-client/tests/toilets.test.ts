import { describe, expect, it } from "vitest";
import { filenameFromContentDisposition } from "../src/lib/client";
import { photoUrl, resolvePhotoUrls } from "../src/lib/photos";
import { EMPTY_TOILET_FILTERS, buildToiletSearchParams } from "../src/lib/toilets";

const PHOTO_KEY = "toilets/123e4567-e89b-12d3-a456-426614174000.jpg";

describe("toilet search params", () => {
  it("omits empty filters, trims q, and appends paging when requested", () => {
    const params = buildToiletSearchParams(
      {
        ...EMPTY_TOILET_FILTERS,
        q: "  Bến Thành  ",
        status: "ACTIVE",
        toiletType: "MALL",
      },
      { page: 2, pageSize: 20 },
    );
    expect(params.toString()).toBe(
      "q=B%E1%BA%BFn+Th%C3%A0nh&status=ACTIVE&toiletType=MALL&page=2&pageSize=20",
    );
  });

  it("builds export params without paging", () => {
    const params = buildToiletSearchParams({
      ...EMPTY_TOILET_FILTERS,
      verificationStatus: "REPORTED",
      gender: "UNISEX",
    });
    expect(params.toString()).toBe("verificationStatus=REPORTED&gender=UNISEX");
  });
});

describe("photo URLs", () => {
  it("uses absolute and root-relative URLs directly", () => {
    expect(photoUrl("https://cdn.example.com/a.jpg", "full")).toBe(
      "https://cdn.example.com/a.jpg",
    );
    expect(photoUrl("/api/media/photos?key=x", "thumb")).toBe(
      "/api/media/photos?key=x",
    );
  });

  it("routes storage keys through the Next media proxy", () => {
    const encoded = encodeURIComponent(PHOTO_KEY);
    expect(photoUrl(PHOTO_KEY, "thumb")).toBe(
      `/api/media/photos?key=${encoded}&size=thumb`,
    );
    expect(photoUrl(PHOTO_KEY, "full")).toBe(
      `/api/media/photos?key=${encoded}&size=full`,
    );
  });

  it("returns null for empty values and resolves thumbnail variants", () => {
    expect(photoUrl(null)).toBeNull();
    expect(photoUrl("   ")).toBeNull();

    const keyed = resolvePhotoUrls({ url: PHOTO_KEY, thumbnailUrl: null });
    const encoded = encodeURIComponent(PHOTO_KEY);
    expect(keyed.thumb).toBe(`/api/media/photos?key=${encoded}&size=thumb`);
    expect(keyed.full).toBe(`/api/media/photos?key=${encoded}&size=full`);

    const absolute = resolvePhotoUrls({
      url: "https://cdn.example.com/full.jpg",
      thumbnailUrl: "https://cdn.example.com/thumb.jpg",
    });
    expect(absolute.thumb).toBe("https://cdn.example.com/thumb.jpg");
    expect(absolute.full).toBe("https://cdn.example.com/full.jpg");
  });
});

describe("content-disposition filenames", () => {
  it("extracts quoted and UTF-8 filenames", () => {
    expect(
      filenameFromContentDisposition(
        'attachment; filename="wc-finder-toilets.csv"',
        "fallback.csv",
      ),
    ).toBe("wc-finder-toilets.csv");
    expect(
      filenameFromContentDisposition(
        "attachment; filename*=UTF-8''wc%20finder.csv",
        "fallback.csv",
      ),
    ).toBe("wc finder.csv");
  });

  it("falls back and sanitizes unsafe characters", () => {
    expect(filenameFromContentDisposition(null, "fallback.csv")).toBe(
      "fallback.csv",
    );
    const sanitized = filenameFromContentDisposition(
      'attachment; filename="../../evil\r\n.csv"',
      "fallback.csv",
    );
    expect(sanitized).not.toContain("/");
    expect(sanitized).not.toContain("..");
    expect(sanitized).not.toMatch(/[\r\n]/);
  });
});
