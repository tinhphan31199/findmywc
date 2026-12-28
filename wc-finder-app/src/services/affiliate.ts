import { api } from "./api";
import { isSafeAffiliateHttpsUrl } from "../utils/affiliate";

export interface AffiliateProviderSummary {
  id: string;
  name: string;
  slug: string;
}

export interface AffiliateProductCard {
  id: string;
  name: string;
  slug: string;
  shortDescription: string;
  imageKey: string | null;
  imageUrl: string | null;
  priceOriginal: number | null;
  priceSale: number | null;
  reason: string;
  ctaLabel: string;
  featured: boolean;
  provider: AffiliateProviderSummary;
}

export interface AffiliateCategoryPayload {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageKey: string | null;
  displayOrder: number;
}

export interface AffiliateCollection extends AffiliateCategoryPayload {
  products: AffiliateProductCard[];
}

export interface AffiliateDiscoverResponse {
  disclosure: string;
  priceNote: string;
  featured: AffiliateProductCard[];
  collections: AffiliateCollection[];
}

export interface AffiliateProductDetail extends AffiliateProductCard {
  description: string | null;
  category: AffiliateCategoryPayload;
  disclosure: string;
  priceNote: string;
}

export const affiliateApi = {
  discover(): Promise<AffiliateDiscoverResponse> {
    return api.get<AffiliateDiscoverResponse>("/affiliate/discover");
  },

  detail(id: string): Promise<AffiliateProductDetail> {
    return api.get<AffiliateProductDetail>(
      `/affiliate/products/${encodeURIComponent(id)}`,
    );
  },

  recordView(id: string): Promise<{ ok: boolean }> {
    return api.post<{ ok: boolean }>(
      `/affiliate/products/${encodeURIComponent(id)}/view`,
      { source: "app" },
      true,
    );
  },

  async click(id: string): Promise<string> {
    const res = await api.post<{ url?: unknown }>(
      `/affiliate/products/${encodeURIComponent(id)}/click`,
      { source: "app" },
      true,
    );
    const url = res?.url;
    if (!isSafeAffiliateHttpsUrl(url)) {
      throw new Error("Liên kết sản phẩm chưa hợp lệ.");
    }
    return url;
  },
};
