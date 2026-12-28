import { describe, expect, it } from "vitest";
import {
  AFFILIATE_ARTWORKS,
  AFFILIATE_ARTWORK_KEYS,
  EMPTY_AFFILIATE_CATEGORY_FORM,
  EMPTY_AFFILIATE_PRODUCT_FILTERS,
  EMPTY_AFFILIATE_PRODUCT_FORM,
  EMPTY_AFFILIATE_PROVIDER_FORM,
  affiliateArtworkUrl,
  affiliateCategoryArtworkKey,
  affiliateCategoryArtworkUrl,
  affiliateCategoryFormToPayload,
  affiliateCategoryToFormValues,
  affiliateProductArtworkKey,
  affiliateProductArtworkUrl,
  affiliateProductFormToPayload,
  affiliateProductToFormValues,
  affiliateProviderFormToPayload,
  affiliateProviderToFormValues,
  affiliateStatusLabel,
  affiliateVisibility,
  buildAffiliateProductSearchParams,
  campaignWindowLabel,
  campaignWindowState,
  discountPercent,
  formatPriceVnd,
  formatRatePercent,
  hasActiveAffiliateProductFilters,
  hostMatchesAllowedDomains,
  isAffiliateArtworkKey,
  normalizeAllowedDomains,
  validateAffiliateCategoryForm,
  validateAffiliateProductForm,
  validateAffiliateProviderForm,
} from "../src/lib/affiliate";
import type {
  AffiliateCategory,
  AffiliateProductAdmin,
  AffiliateProvider,
} from "../src/lib/types";

const CATEGORY: AffiliateCategory = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Bộ cứu hộ khi đi WC công cộng",
  slug: "wc-cuu-ho",
  description: "Những món nhỏ gọn",
  imageKey: "AFFILIATE_COLLECTION_WC",
  displayOrder: 1,
  status: "ACTIVE",
  productCount: 4,
  createdAt: "2026-12-01T10:00:00",
  updatedAt: "2026-12-02T10:00:00",
};

const PROVIDER: AffiliateProvider = {
  id: "a1111111-1111-4111-8111-111111111111",
  name: "Shopee",
  slug: "shopee",
  websiteUrl: "https://shopee.vn/",
  allowedDomains: "shopee.vn, s.shopee.vn",
  status: "ACTIVE",
  productCount: 3,
  createdAt: "2026-12-01T10:00:00",
  updatedAt: "2026-12-02T10:00:00",
};

const PRODUCT: AffiliateProductAdmin = {
  id: "b0000000-0000-4000-8000-000000000001",
  categoryId: CATEGORY.id,
  categoryName: CATEGORY.name,
  categorySlug: CATEGORY.slug,
  providerId: PROVIDER.id,
  providerName: PROVIDER.name,
  name: "Gói khăn ướt du lịch",
  slug: "goi-khan-uot-du-lich",
  shortDescription: "Gọn nhẹ, tiện mang theo",
  description: "Mô tả dài",
  imageKey: null,
  imageUrl: null,
  affiliateUrl: "https://s.shopee.vn/abc",
  priceOriginal: 25000,
  priceSale: 19000,
  commissionRate: 8.5,
  reason: "Gọn trong túi áo",
  ctaLabel: "Xem ưu đãi",
  featured: true,
  displayOrder: 2,
  status: "ACTIVE",
  startsAt: "2026-12-01T01:00:00",
  endsAt: "2026-12-31T16:59:00",
  createdBy: "admin:1",
  createdAt: "2026-12-01T10:00:00",
  updatedAt: "2026-12-02T10:00:00",
  viewCount: 12,
  clickCount: 3,
};

describe("affiliate artworks", () => {
  it("exposes exactly the five app artwork keys and S3-proxied WebP URLs", () => {
    expect(AFFILIATE_ARTWORKS).toHaveLength(5);
    expect(AFFILIATE_ARTWORK_KEYS).toEqual([
      "AFFILIATE_HERO",
      "AFFILIATE_COLLECTION_WC",
      "AFFILIATE_COLLECTION_TRAVEL",
      "AFFILIATE_COLLECTION_MOTO",
      "AFFILIATE_EMPTY",
    ]);
    for (const artwork of AFFILIATE_ARTWORKS) {
      expect(artwork.url).toBe(`/api/media/affiliate-art/${artwork.key}.webp`);
    }
    expect(isAffiliateArtworkKey("AFFILIATE_HERO")).toBe(true);
    expect(isAffiliateArtworkKey("PRODUCT_WET_WIPES")).toBe(false);
    expect(affiliateArtworkUrl("AFFILIATE_EMPTY")).toBe(
      "/api/media/affiliate-art/AFFILIATE_EMPTY.webp",
    );
    expect(affiliateArtworkUrl("PRODUCT_WET_WIPES")).toBeNull();
  });

  it("resolves category and product artwork with collection fallbacks", () => {
    expect(affiliateCategoryArtworkKey(CATEGORY)).toBe(
      "AFFILIATE_COLLECTION_WC",
    );
    expect(
      affiliateCategoryArtworkKey({
        slug: "du-lich-2-ngay",
        imageKey: null,
      }),
    ).toBe("AFFILIATE_COLLECTION_TRAVEL");
    expect(
      affiliateCategoryArtworkKey({
        slug: "phu-kien-xe-may",
        imageKey: "PRODUCT_OLD",
      }),
    ).toBe("AFFILIATE_COLLECTION_MOTO");
    expect(
      affiliateCategoryArtworkKey({ slug: "khac", imageKey: null }),
    ).toBe("AFFILIATE_COLLECTION_WC");
    expect(affiliateCategoryArtworkUrl(CATEGORY)).toBe(
      "/api/media/affiliate-art/AFFILIATE_COLLECTION_WC.webp",
    );

    expect(affiliateProductArtworkKey(PRODUCT, CATEGORY)).toBe(
      "AFFILIATE_COLLECTION_WC",
    );
    expect(
      affiliateProductArtworkKey(
        { ...PRODUCT, imageKey: "AFFILIATE_COLLECTION_MOTO" },
        CATEGORY,
      ),
    ).toBe("AFFILIATE_COLLECTION_MOTO");
    expect(
      affiliateProductArtworkUrl(
        { ...PRODUCT, categorySlug: "du-lich-2-ngay" },
        null,
      ),
    ).toBe("/api/media/affiliate-art/AFFILIATE_COLLECTION_TRAVEL.webp");
  });
});

describe("affiliate formatting", () => {
  it("formats status, prices, rates, discounts and campaign windows", () => {
    expect(affiliateStatusLabel("ACTIVE")).toBe("Đang hiển thị");
    expect(affiliateStatusLabel("HIDDEN")).toBe("Đã ẩn");
    expect(formatPriceVnd(25000)).toBe("25.000 ₫");
    expect(formatPriceVnd(null)).toBe("—");
    expect(formatRatePercent(12.345)).toBe("12,35%");
    expect(formatRatePercent(null)).toBe("—");
    expect(discountPercent(25000, 19000)).toBe(24);
    expect(discountPercent(25000, 25000)).toBeNull();
    expect(discountPercent(0, 1000)).toBeNull();

    expect(campaignWindowLabel(null, null)).toBe("Không giới hạn thời gian");
    expect(campaignWindowLabel("2026-12-01T01:00:00", null)).toContain(
      "01/12/2026",
    );
  });

  it("derives campaign and effective visibility states", () => {
    const now = new Date("2026-12-28T05:00:00Z");
    expect(campaignWindowState(null, null, now)).toBe("always");
    expect(
      campaignWindowState("2026-12-29T01:00:00", null, now),
    ).toBe("scheduled");
    expect(
      campaignWindowState("2026-12-01T01:00:00", "2026-12-20T01:00:00", now),
    ).toBe("expired");
    expect(campaignWindowState(PRODUCT.startsAt, PRODUCT.endsAt, now)).toBe(
      "active",
    );
    expect(affiliateVisibility(PRODUCT, now)).toBe("visible");
    expect(affiliateVisibility({ ...PRODUCT, status: "HIDDEN" }, now)).toBe(
      "hidden",
    );
    expect(
      affiliateVisibility(
        { ...PRODUCT, startsAt: "2026-12-29T01:00:00", endsAt: null },
        now,
      ),
    ).toBe("scheduled");
    expect(
      affiliateVisibility(
        { ...PRODUCT, startsAt: null, endsAt: "2026-12-20T01:00:00" },
        now,
      ),
    ).toBe("expired");
  });
});

describe("affiliate product filters", () => {
  it("builds trimmed search params and detects active filters", () => {
    const params = buildAffiliateProductSearchParams(
      {
        ...EMPTY_AFFILIATE_PRODUCT_FILTERS,
        q: "  khăn ướt ",
        status: "ACTIVE",
        categoryId: CATEGORY.id,
        providerId: PROVIDER.id,
        featured: "true",
      },
      { page: 2, pageSize: 20 },
    );
    expect(params.get("q")).toBe("khăn ướt");
    expect(params.get("status")).toBe("ACTIVE");
    expect(params.get("categoryId")).toBe(CATEGORY.id);
    expect(params.get("providerId")).toBe(PROVIDER.id);
    expect(params.get("featured")).toBe("true");
    expect(params.get("page")).toBe("2");
    expect(params.get("pageSize")).toBe("20");

    expect(buildAffiliateProductSearchParams(EMPTY_AFFILIATE_PRODUCT_FILTERS).toString()).toBe("");
    expect(hasActiveAffiliateProductFilters(EMPTY_AFFILIATE_PRODUCT_FILTERS)).toBe(false);
    expect(
      hasActiveAffiliateProductFilters({
        ...EMPTY_AFFILIATE_PRODUCT_FILTERS,
        q: "  ",
      }),
    ).toBe(false);
    expect(
      hasActiveAffiliateProductFilters({
        ...EMPTY_AFFILIATE_PRODUCT_FILTERS,
        featured: "false",
      }),
    ).toBe(true);
  });
});

describe("affiliate product form", () => {
  it("converts a product record to form values and back to a payload", () => {
    const form = affiliateProductToFormValues(PRODUCT);
    expect(form.imageKey).toBe("");
    expect(form.priceOriginal).toBe("25000");
    expect(form.priceSale).toBe("19000");
    expect(form.commissionRate).toBe("8.5");
    expect(form.displayOrder).toBe("2");
    expect(form.featured).toBe(true);
    expect(form.startsAt).toBeTruthy();
    expect(form.endsAt).toBeTruthy();

    const payload = affiliateProductFormToPayload({
      ...form,
      name: "  Gói khăn ướt  ",
      slug: "  ",
      description: "  Mô tả  ",
      imageKey: "AFFILIATE_COLLECTION_WC",
      imageUrl: " https://cdn.shopee.vn/a.jpg ",
      priceOriginal: "25.000",
      priceSale: "19,000",
      commissionRate: "8,126",
      affiliateUrl: " https://s.shopee.vn/abc ",
      ctaLabel: " ",
    });
    expect(payload).toMatchObject({
      categoryId: CATEGORY.id,
      providerId: PROVIDER.id,
      name: "Gói khăn ướt",
      slug: null,
      description: "Mô tả",
      imageKey: "AFFILIATE_COLLECTION_WC",
      imageUrl: "https://cdn.shopee.vn/a.jpg",
      affiliateUrl: "https://s.shopee.vn/abc",
      priceOriginal: 25000,
      priceSale: 19000,
      commissionRate: 8.13,
      ctaLabel: null,
      featured: true,
      displayOrder: 2,
      status: "ACTIVE",
    });
    expect(payload.startsAt).toBe(
      new Date(form.startsAt).toISOString(),
    );
    expect(payload.endsAt).toBe(new Date(form.endsAt).toISOString());
  });

  it("validates required fields, prices, commission, URLs and campaign window", () => {
    const empty = validateAffiliateProductForm(EMPTY_AFFILIATE_PRODUCT_FORM);
    expect(empty.categoryId).toBeTruthy();
    expect(empty.providerId).toBeTruthy();
    expect(empty.name).toBeTruthy();
    expect(empty.shortDescription).toBeTruthy();
    expect(empty.affiliateUrl).toBeTruthy();
    expect(empty.reason).toBeTruthy();

    const invalid = validateAffiliateProductForm(
      {
        ...EMPTY_AFFILIATE_PRODUCT_FORM,
        categoryId: CATEGORY.id,
        providerId: PROVIDER.id,
        name: "Sản phẩm",
        shortDescription: "Mô tả",
        reason: "Lý do",
        affiliateUrl: "https://shopee.vn.evil.com/x",
        imageUrl: "http://cdn.shopee.vn/a.jpg",
        imageKey: "PRODUCT_WET_WIPES" as never,
        priceOriginal: "1000",
        priceSale: "2000",
        commissionRate: "100.5",
        displayOrder: "-1",
        startsAt: "2026-12-28T10:00",
        endsAt: "2026-12-28T09:00",
      },
      PROVIDER,
    );
    expect(invalid.affiliateUrl).toContain("shopee.vn");
    expect(invalid.imageUrl).toBeTruthy();
    expect(invalid.imageKey).toBeTruthy();
    expect(invalid.priceSale).toBe("Giá bán không được lớn hơn giá gốc.");
    expect(invalid.commissionRate).toBeTruthy();
    expect(invalid.displayOrder).toBeTruthy();
    expect(invalid.endsAt).toBeTruthy();

    expect(
      validateAffiliateProductForm(
        {
          ...EMPTY_AFFILIATE_PRODUCT_FORM,
          categoryId: CATEGORY.id,
          providerId: PROVIDER.id,
          name: "Sản phẩm",
          shortDescription: "Mô tả",
          reason: "Lý do",
          affiliateUrl: "https://s.shopee.vn/abc",
          priceOriginal: "25.000",
          priceSale: "19.000",
          commissionRate: "8,5",
          startsAt: "2026-12-28T08:00",
          endsAt: "2026-12-30T08:00",
        },
        PROVIDER,
      ),
    ).toEqual({});
  });

  it("rejects unsafe or malformed affiliate URLs", () => {
    for (const url of [
      "http://shopee.vn/x",
      "javascript:alert(1)",
      "https://user:pass@shopee.vn/x",
      "https://shopee.vn:8443/x",
      "https://shopee.vn/x y",
      " ",
    ]) {
      const errors = validateAffiliateProductForm(
        {
          ...EMPTY_AFFILIATE_PRODUCT_FORM,
          categoryId: CATEGORY.id,
          providerId: PROVIDER.id,
          name: "Sản phẩm",
          shortDescription: "Mô tả",
          reason: "Lý do",
          affiliateUrl: url,
        },
        PROVIDER,
      );
      expect(errors.affiliateUrl, url).toBeTruthy();
    }
  });
});

describe("affiliate category and provider forms", () => {
  it("converts and validates category forms", () => {
    expect(affiliateCategoryToFormValues(CATEGORY)).toEqual({
      name: CATEGORY.name,
      slug: "wc-cuu-ho",
      description: "Những món nhỏ gọn",
      imageKey: "AFFILIATE_COLLECTION_WC",
      displayOrder: "1",
      status: "ACTIVE",
    });
    expect(validateAffiliateCategoryForm(EMPTY_AFFILIATE_CATEGORY_FORM).name).toBeTruthy();
    expect(
      validateAffiliateCategoryForm({
        ...EMPTY_AFFILIATE_CATEGORY_FORM,
        name: "Danh mục",
        imageKey: "PRODUCT_WET_WIPES" as never,
        displayOrder: "abc",
      }),
    ).toMatchObject({
      imageKey: expect.any(String),
      displayOrder: expect.any(String),
    });
    expect(
      affiliateCategoryFormToPayload({
        ...EMPTY_AFFILIATE_CATEGORY_FORM,
        name: "  Bộ du lịch  ",
        slug: " ",
        description: "  ",
        imageKey: "AFFILIATE_COLLECTION_TRAVEL",
        displayOrder: "3",
      }),
    ).toEqual({
      name: "Bộ du lịch",
      slug: null,
      description: null,
      imageKey: "AFFILIATE_COLLECTION_TRAVEL",
      displayOrder: 3,
      status: "ACTIVE",
    });
  });

  it("normalizes provider domains and validates provider forms", () => {
    expect(normalizeAllowedDomains(" Shopee.vn, s.shopee.vn; SHOPEE.VN ")).toEqual({
      domains: ["shopee.vn", "s.shopee.vn"],
      invalid: [],
    });
    expect(normalizeAllowedDomains("shopee.vn/path *.shopee.vn localhost")).toEqual({
      domains: [],
      invalid: ["shopee.vn/path", "*.shopee.vn", "localhost"],
    });
    expect(hostMatchesAllowedDomains("https://s.shopee.vn/x", PROVIDER.allowedDomains)).toBe(true);
    expect(hostMatchesAllowedDomains("https://evilshopee.vn/x", PROVIDER.allowedDomains)).toBe(false);

    expect(affiliateProviderToFormValues(PROVIDER)).toEqual({
      name: "Shopee",
      slug: "shopee",
      websiteUrl: "https://shopee.vn/",
      allowedDomains: "shopee.vn, s.shopee.vn",
      status: "ACTIVE",
    });
    expect(validateAffiliateProviderForm(EMPTY_AFFILIATE_PROVIDER_FORM)).toMatchObject({
      name: expect.any(String),
      websiteUrl: expect.any(String),
      allowedDomains: expect.any(String),
    });
    expect(
      validateAffiliateProviderForm({
        ...EMPTY_AFFILIATE_PROVIDER_FORM,
        name: "Tiki",
        websiteUrl: "http://tiki.vn",
        allowedDomains: "tiki.vn/path",
      }),
    ).toMatchObject({
      websiteUrl: expect.any(String),
      allowedDomains: expect.any(String),
    });
    expect(
      affiliateProviderFormToPayload({
        ...EMPTY_AFFILIATE_PROVIDER_FORM,
        name: " Shopee ",
        slug: " ",
        websiteUrl: " https://shopee.vn/ ",
        allowedDomains: " Shopee.vn, s.shopee.vn; shopee.vn ",
      }),
    ).toEqual({
      name: "Shopee",
      slug: null,
      websiteUrl: "https://shopee.vn/",
      allowedDomains: "shopee.vn, s.shopee.vn",
      status: "ACTIVE",
    });
  });
});
