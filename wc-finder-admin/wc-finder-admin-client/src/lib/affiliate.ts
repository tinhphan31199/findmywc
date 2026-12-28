import { formatNumber } from "./format";
import type {
  AffiliateArtworkKey,
  AffiliateCategory,
  AffiliateCategoryWritePayload,
  AffiliateProductAdmin,
  AffiliateProductWritePayload,
  AffiliateProvider,
  AffiliateProviderWritePayload,
  AffiliateStatus,
} from "./types";

export const AFFILIATE_STATUS_OPTIONS: readonly AffiliateStatus[] = [
  "ACTIVE",
  "HIDDEN",
];

export const AFFILIATE_STATUS_LABELS: Record<AffiliateStatus, string> = {
  ACTIVE: "Đang hiển thị",
  HIDDEN: "Đã ẩn",
};

export const AFFILIATE_PAGE_SIZE = 20;
export const AFFILIATE_STATS_DAY_OPTIONS = [7, 30, 90] as const;
export const AFFILIATE_MAX_PRICE = 1_000_000_000_000;
export const AFFILIATE_MAX_DISPLAY_ORDER = 1_000_000;

export function affiliateStatusLabel(value: string | null | undefined): string {
  if (value === "ACTIVE" || value === "HIDDEN") {
    return AFFILIATE_STATUS_LABELS[value];
  }
  return value?.trim() || "—";
}

export interface AffiliateArtworkOption {
  key: AffiliateArtworkKey;
  label: string;
  shortLabel: string;
  description: string;
  url: string;
  wide: boolean;
}

export function affiliateArtworkMediaUrl(key: AffiliateArtworkKey): string {
  return `/api/media/affiliate-art/${key}.webp`;
}

export const AFFILIATE_ARTWORKS: readonly AffiliateArtworkOption[] = [
  {
    key: "AFFILIATE_HERO",
    label: "Ảnh bìa Góc tiện ích",
    shortLabel: "Ảnh bìa",
    description: "Ảnh ngang 16:9 cho banner đầu màn hình Góc tiện ích.",
    url: affiliateArtworkMediaUrl("AFFILIATE_HERO"),
    wide: true,
  },
  {
    key: "AFFILIATE_COLLECTION_WC",
    label: "Bộ WC công cộng",
    shortLabel: "WC công cộng",
    description: "Bìa bộ cứu hộ khi đi WC công cộng.",
    url: affiliateArtworkMediaUrl("AFFILIATE_COLLECTION_WC"),
    wide: false,
  },
  {
    key: "AFFILIATE_COLLECTION_TRAVEL",
    label: "Bộ du lịch 2 ngày",
    shortLabel: "Du lịch",
    description: "Bìa bộ đồ dùng cho chuyến đi 2 ngày.",
    url: affiliateArtworkMediaUrl("AFFILIATE_COLLECTION_TRAVEL"),
    wide: false,
  },
  {
    key: "AFFILIATE_COLLECTION_MOTO",
    label: "Bộ phụ kiện xe máy",
    shortLabel: "Xe máy",
    description: "Bìa bộ phụ kiện cho chuyến đi xe máy.",
    url: affiliateArtworkMediaUrl("AFFILIATE_COLLECTION_MOTO"),
    wide: false,
  },
  {
    key: "AFFILIATE_EMPTY",
    label: "Trạng thái trống",
    shortLabel: "Trạng thái trống",
    description: "Ảnh vuông hiển thị khi bộ sưu tập chưa có sản phẩm.",
    url: affiliateArtworkMediaUrl("AFFILIATE_EMPTY"),
    wide: false,
  },
];

export const AFFILIATE_ARTWORK_KEYS: readonly AffiliateArtworkKey[] =
  AFFILIATE_ARTWORKS.map((artwork) => artwork.key);

const ARTWORK_BY_KEY = new Map<AffiliateArtworkKey, AffiliateArtworkOption>(
  AFFILIATE_ARTWORKS.map((artwork) => [artwork.key, artwork]),
);

export function isAffiliateArtworkKey(
  value: string | null | undefined,
): value is AffiliateArtworkKey {
  return Boolean(value && ARTWORK_BY_KEY.has(value as AffiliateArtworkKey));
}

export function affiliateArtworkLabel(
  key: string | null | undefined,
): string {
  return isAffiliateArtworkKey(key)
    ? ARTWORK_BY_KEY.get(key)!.label
    : "Theo bộ sưu tập";
}

export function affiliateArtworkUrl(
  key: string | null | undefined,
): string | null {
  return isAffiliateArtworkKey(key) ? ARTWORK_BY_KEY.get(key)!.url : null;
}

const COLLECTION_FALLBACK_BY_SLUG: Record<string, AffiliateArtworkKey> = {
  "wc-cuu-ho": "AFFILIATE_COLLECTION_WC",
  "du-lich-2-ngay": "AFFILIATE_COLLECTION_TRAVEL",
  "phu-kien-xe-may": "AFFILIATE_COLLECTION_MOTO",
};

export function affiliateCategoryArtworkKey(category: {
  slug?: string | null;
  imageKey?: string | null;
}): AffiliateArtworkKey {
  if (isAffiliateArtworkKey(category.imageKey)) {
    return category.imageKey;
  }
  return (
    COLLECTION_FALLBACK_BY_SLUG[category.slug?.trim() ?? ""] ??
    "AFFILIATE_COLLECTION_WC"
  );
}

export function affiliateCategoryArtworkUrl(category: {
  slug?: string | null;
  imageKey?: string | null;
}): string {
  return ARTWORK_BY_KEY.get(affiliateCategoryArtworkKey(category))!.url;
}

export function affiliateProductArtworkKey(
  product: Pick<AffiliateProductAdmin, "imageKey" | "categorySlug">,
  category?: Pick<AffiliateCategory, "slug" | "imageKey"> | null,
): AffiliateArtworkKey {
  if (isAffiliateArtworkKey(product.imageKey)) {
    return product.imageKey;
  }
  return affiliateCategoryArtworkKey(
    category ?? { slug: product.categorySlug, imageKey: null },
  );
}

export function affiliateProductArtworkUrl(
  product: Pick<AffiliateProductAdmin, "imageKey" | "categorySlug">,
  category?: Pick<AffiliateCategory, "slug" | "imageKey"> | null,
): string {
  return ARTWORK_BY_KEY.get(affiliateProductArtworkKey(product, category))!.url;
}

export function formatPriceVnd(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return `${formatNumber(value)} ₫`;
}

const rateFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 2,
});

export function formatRatePercent(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return `${rateFormatter.format(value)}%`;
}

export function discountPercent(
  original: number | null | undefined,
  sale: number | null | undefined,
): number | null {
  if (
    typeof original !== "number" ||
    typeof sale !== "number" ||
    !Number.isFinite(original) ||
    !Number.isFinite(sale) ||
    original <= 0 ||
    sale >= original
  ) {
    return null;
  }
  return Math.round(((original - sale) / original) * 100);
}

const NAIVE_UTC_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

function parseApiUtc(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const normalized = NAIVE_UTC_TIMESTAMP.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : trimmed;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function toLocalDateTimeInput(value: string | null | undefined): string {
  const date = parseApiUtc(value);
  if (!date) {
    return "";
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate(),
  )}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function fromLocalDateTimeInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export type AffiliateCampaignState =
  | "always"
  | "scheduled"
  | "active"
  | "expired";

export function campaignWindowState(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  now: Date = new Date(),
): AffiliateCampaignState {
  const start = parseApiUtc(startsAt);
  const end = parseApiUtc(endsAt);
  if (!start && !end) {
    return "always";
  }
  if (start && now.getTime() < start.getTime()) {
    return "scheduled";
  }
  if (end && now.getTime() > end.getTime()) {
    return "expired";
  }
  return "active";
}

export const AFFILIATE_CAMPAIGN_LABELS: Record<AffiliateCampaignState, string> =
  {
    always: "Không giới hạn",
    scheduled: "Chưa tới lịch",
    active: "Trong chiến dịch",
    expired: "Hết chiến dịch",
  };

export function campaignWindowLabel(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
): string {
  const start = parseApiUtc(startsAt);
  const end = parseApiUtc(endsAt);
  if (!start && !end) {
    return "Không giới hạn thời gian";
  }
  const startLabel = start
    ? `${pad2(start.getDate())}/${pad2(start.getMonth() + 1)}/${start.getFullYear()} ${pad2(start.getHours())}:${pad2(start.getMinutes())}`
    : "Bắt đầu ngay";
  const endLabel = end
    ? `${pad2(end.getDate())}/${pad2(end.getMonth() + 1)}/${end.getFullYear()} ${pad2(end.getHours())}:${pad2(end.getMinutes())}`
    : "Không kết thúc";
  return `${startLabel} → ${endLabel}`;
}

export type AffiliateVisibility =
  | "visible"
  | "hidden"
  | "scheduled"
  | "expired";

export function affiliateVisibility(
  product: Pick<AffiliateProductAdmin, "status" | "startsAt" | "endsAt">,
  now: Date = new Date(),
): AffiliateVisibility {
  if (product.status !== "ACTIVE") {
    return "hidden";
  }
  const campaign = campaignWindowState(product.startsAt, product.endsAt, now);
  if (campaign === "scheduled") {
    return "scheduled";
  }
  if (campaign === "expired") {
    return "expired";
  }
  return "visible";
}

export const AFFILIATE_VISIBILITY_LABELS: Record<AffiliateVisibility, string> = {
  visible: "Đang hiển thị",
  hidden: "Đã ẩn",
  scheduled: "Chờ tới lịch",
  expired: "Hết chiến dịch",
};

export interface AffiliateProductFilterValues {
  q: string;
  status: AffiliateStatus | "";
  categoryId: string;
  providerId: string;
  featured: "" | "true" | "false";
}

export const EMPTY_AFFILIATE_PRODUCT_FILTERS: AffiliateProductFilterValues = {
  q: "",
  status: "",
  categoryId: "",
  providerId: "",
  featured: "",
};

export function buildAffiliateProductSearchParams(
  filters: AffiliateProductFilterValues,
  paging?: { page: number; pageSize: number },
): URLSearchParams {
  const params = new URLSearchParams();
  const query = filters.q.trim();
  if (query) {
    params.set("q", query);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.categoryId) {
    params.set("categoryId", filters.categoryId);
  }
  if (filters.providerId) {
    params.set("providerId", filters.providerId);
  }
  if (filters.featured) {
    params.set("featured", filters.featured);
  }
  if (paging) {
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params;
}

export function hasActiveAffiliateProductFilters(
  filters: AffiliateProductFilterValues,
): boolean {
  return Boolean(
    filters.q.trim() ||
      filters.status ||
      filters.categoryId ||
      filters.providerId ||
      filters.featured,
  );
}

export interface AffiliateCategoryFormValues {
  name: string;
  slug: string;
  description: string;
  imageKey: AffiliateArtworkKey | "";
  displayOrder: string;
  status: AffiliateStatus;
}

export type AffiliateCategoryFormField = keyof AffiliateCategoryFormValues;
export type AffiliateCategoryFormErrors = Partial<
  Record<AffiliateCategoryFormField, string>
>;

export const EMPTY_AFFILIATE_CATEGORY_FORM: AffiliateCategoryFormValues = {
  name: "",
  slug: "",
  description: "",
  imageKey: "",
  displayOrder: "0",
  status: "ACTIVE",
};

export function affiliateCategoryToFormValues(
  category: AffiliateCategory,
): AffiliateCategoryFormValues {
  return {
    name: category.name,
    slug: category.slug,
    description: category.description ?? "",
    imageKey: isAffiliateArtworkKey(category.imageKey)
      ? category.imageKey
      : "",
    displayOrder: String(category.displayOrder),
    status: category.status,
  };
}

function validateDisplayOrder(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  if (!/^\d+$/.test(trimmed)) {
    return "Thứ tự hiển thị phải là số nguyên từ 0 đến 1.000.000.";
  }
  const value = Number(trimmed);
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > AFFILIATE_MAX_DISPLAY_ORDER
  ) {
    return "Thứ tự hiển thị phải là số nguyên từ 0 đến 1.000.000.";
  }
  return undefined;
}

function parseDisplayOrder(raw: string): number {
  const trimmed = raw.trim();
  return trimmed ? Number(trimmed) : 0;
}

function optionalText(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

export function validateAffiliateCategoryForm(
  values: AffiliateCategoryFormValues,
): AffiliateCategoryFormErrors {
  const errors: AffiliateCategoryFormErrors = {};
  const name = values.name.trim();
  if (!name) {
    errors.name = "Vui lòng nhập tên danh mục.";
  } else if (name.length > 150) {
    errors.name = "Tên danh mục tối đa 150 ký tự.";
  }
  if (values.slug.trim().length > 80) {
    errors.slug = "Slug tối đa 80 ký tự.";
  }
  if (values.description.trim().length > 2000) {
    errors.description = "Mô tả tối đa 2000 ký tự.";
  }
  if (values.imageKey && !isAffiliateArtworkKey(values.imageKey)) {
    errors.imageKey = "Ảnh minh hoạ không hợp lệ.";
  }
  const orderError = validateDisplayOrder(values.displayOrder);
  if (orderError) {
    errors.displayOrder = orderError;
  }
  if (!AFFILIATE_STATUS_OPTIONS.includes(values.status)) {
    errors.status = "Trạng thái danh mục không hợp lệ.";
  }
  return errors;
}

export function affiliateCategoryFormToPayload(
  values: AffiliateCategoryFormValues,
): AffiliateCategoryWritePayload {
  return {
    name: values.name.trim(),
    slug: optionalText(values.slug),
    description: optionalText(values.description),
    imageKey: values.imageKey || null,
    displayOrder: parseDisplayOrder(values.displayOrder),
    status: values.status,
  };
}

export interface AffiliateProviderFormValues {
  name: string;
  slug: string;
  websiteUrl: string;
  allowedDomains: string;
  status: AffiliateStatus;
}

export type AffiliateProviderFormField = keyof AffiliateProviderFormValues;
export type AffiliateProviderFormErrors = Partial<
  Record<AffiliateProviderFormField, string>
>;

export const EMPTY_AFFILIATE_PROVIDER_FORM: AffiliateProviderFormValues = {
  name: "",
  slug: "",
  websiteUrl: "",
  allowedDomains: "",
  status: "ACTIVE",
};

export function affiliateProviderToFormValues(
  provider: AffiliateProvider,
): AffiliateProviderFormValues {
  return {
    name: provider.name,
    slug: provider.slug,
    websiteUrl: provider.websiteUrl,
    allowedDomains: provider.allowedDomains,
    status: provider.status,
  };
}

export function isHttpsUrl(raw: string): boolean {
  const url = raw.trim();
  if (!url || url.length > 2000 || /[\x00-\x20\x7f\\]/.test(url)) {
    return false;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (parsed.port && parsed.port !== "443") {
      return false;
    }
    return Boolean(parsed.hostname) && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function isValidDomain(domain: string): boolean {
  if (
    !domain ||
    domain.length > 253 ||
    domain.includes("://") ||
    domain.includes("/") ||
    domain.includes(":") ||
    domain.includes("*")
  ) {
    return false;
  }
  const labels = domain.split(".");
  if (labels.length < 2) {
    return false;
  }
  if (!labels.every((label) => DOMAIN_LABEL.test(label))) {
    return false;
  }
  return /[a-z]/.test(labels[labels.length - 1]);
}

export function normalizeAllowedDomains(raw: string): {
  domains: string[];
  invalid: string[];
} {
  const domains: string[] = [];
  const invalid: string[] = [];
  for (const part of raw.trim().split(/[\s,;]+/)) {
    if (!part) {
      continue;
    }
    const domain = part.trim().toLowerCase().replace(/\.+$/, "");
    if (!isValidDomain(domain)) {
      invalid.push(part);
      continue;
    }
    if (!domains.includes(domain)) {
      domains.push(domain);
    }
  }
  return { domains, invalid };
}

export function hostMatchesAllowedDomains(
  url: string,
  allowedDomainsRaw: string,
): boolean {
  const { domains } = normalizeAllowedDomains(allowedDomainsRaw);
  if (domains.length === 0) {
    return false;
  }
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.+$/, "");
    return domains.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

export function validateAffiliateProviderForm(
  values: AffiliateProviderFormValues,
): AffiliateProviderFormErrors {
  const errors: AffiliateProviderFormErrors = {};
  const name = values.name.trim();
  if (!name) {
    errors.name = "Vui lòng nhập tên nhà cung cấp.";
  } else if (name.length > 150) {
    errors.name = "Tên nhà cung cấp tối đa 150 ký tự.";
  }
  if (values.slug.trim().length > 80) {
    errors.slug = "Slug tối đa 80 ký tự.";
  }
  const websiteUrl = values.websiteUrl.trim();
  if (!websiteUrl) {
    errors.websiteUrl = "Vui lòng nhập địa chỉ website.";
  } else if (websiteUrl.length > 500) {
    errors.websiteUrl = "Địa chỉ website tối đa 500 ký tự.";
  } else if (!isHttpsUrl(websiteUrl)) {
    errors.websiteUrl = "Địa chỉ website phải là URL HTTPS hợp lệ.";
  }
  const allowedDomains = values.allowedDomains.trim();
  if (!allowedDomains) {
    errors.allowedDomains = "Cần ít nhất một tên miền được phép.";
  } else {
    const { domains, invalid } = normalizeAllowedDomains(allowedDomains);
    if (domains.length === 0) {
      errors.allowedDomains = "Cần ít nhất một tên miền được phép.";
    } else if (invalid.length > 0) {
      errors.allowedDomains = `Tên miền không hợp lệ: ${invalid.join(", ")}.`;
    }
  }
  if (!AFFILIATE_STATUS_OPTIONS.includes(values.status)) {
    errors.status = "Trạng thái nhà cung cấp không hợp lệ.";
  }
  return errors;
}

export function affiliateProviderFormToPayload(
  values: AffiliateProviderFormValues,
): AffiliateProviderWritePayload {
  const { domains } = normalizeAllowedDomains(values.allowedDomains);
  return {
    name: values.name.trim(),
    slug: optionalText(values.slug),
    websiteUrl: values.websiteUrl.trim(),
    allowedDomains: domains.join(", "),
    status: values.status,
  };
}

export interface AffiliateProductFormValues {
  categoryId: string;
  providerId: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  imageKey: AffiliateArtworkKey | "";
  imageUrl: string;
  affiliateUrl: string;
  priceOriginal: string;
  priceSale: string;
  commissionRate: string;
  reason: string;
  ctaLabel: string;
  featured: boolean;
  displayOrder: string;
  status: AffiliateStatus;
  startsAt: string;
  endsAt: string;
}

export type AffiliateProductFormField = keyof AffiliateProductFormValues;
export type AffiliateProductFormErrors = Partial<
  Record<AffiliateProductFormField, string>
>;

export const EMPTY_AFFILIATE_PRODUCT_FORM: AffiliateProductFormValues = {
  categoryId: "",
  providerId: "",
  name: "",
  slug: "",
  shortDescription: "",
  description: "",
  imageKey: "",
  imageUrl: "",
  affiliateUrl: "",
  priceOriginal: "",
  priceSale: "",
  commissionRate: "",
  reason: "",
  ctaLabel: "Xem ưu đãi",
  featured: false,
  displayOrder: "0",
  status: "ACTIVE",
  startsAt: "",
  endsAt: "",
};

export function affiliateProductToFormValues(
  product: AffiliateProductAdmin,
): AffiliateProductFormValues {
  return {
    categoryId: product.categoryId,
    providerId: product.providerId,
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    description: product.description ?? "",
    imageKey: isAffiliateArtworkKey(product.imageKey) ? product.imageKey : "",
    imageUrl: product.imageUrl ?? "",
    affiliateUrl: product.affiliateUrl,
    priceOriginal:
      product.priceOriginal === null ? "" : String(product.priceOriginal),
    priceSale: product.priceSale === null ? "" : String(product.priceSale),
    commissionRate:
      product.commissionRate === null ? "" : String(product.commissionRate),
    reason: product.reason,
    ctaLabel: product.ctaLabel,
    featured: product.featured,
    displayOrder: String(product.displayOrder),
    status: product.status,
    startsAt: toLocalDateTimeInput(product.startsAt),
    endsAt: toLocalDateTimeInput(product.endsAt),
  };
}

function parseVndInput(raw: string): {
  value: number | null;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null };
  }
  const digits = trimmed.replace(/[.,\s]/g, "");
  if (!/^\d+$/.test(digits)) {
    return { value: null, error: "Chỉ nhập số tiền VND bằng chữ số." };
  }
  const value = Number(digits);
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > AFFILIATE_MAX_PRICE
  ) {
    return {
      value: null,
      error: "Số tiền vượt quá giới hạn cho phép (tối đa 1.000.000.000.000 ₫).",
    };
  }
  return { value };
}

function parseCommissionInput(raw: string): {
  value: number | null;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null };
  }
  if (!/^\d+(?:[.,]\d+)?$/.test(trimmed)) {
    return { value: null, error: "Hoa hồng phải là số từ 0 đến 100." };
  }
  const value = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    return { value: null, error: "Hoa hồng phải nằm trong khoảng 0 đến 100%." };
  }
  return { value: Math.round(value * 100) / 100 };
}

export function validateAffiliateProductForm(
  values: AffiliateProductFormValues,
  provider?: Pick<AffiliateProvider, "allowedDomains"> | null,
): AffiliateProductFormErrors {
  const errors: AffiliateProductFormErrors = {};

  if (!values.categoryId) {
    errors.categoryId = "Vui lòng chọn danh mục.";
  }
  if (!values.providerId) {
    errors.providerId = "Vui lòng chọn nhà cung cấp.";
  }

  const name = values.name.trim();
  if (!name) {
    errors.name = "Vui lòng nhập tên sản phẩm.";
  } else if (name.length > 200) {
    errors.name = "Tên sản phẩm tối đa 200 ký tự.";
  }

  if (values.slug.trim().length > 120) {
    errors.slug = "Slug tối đa 120 ký tự.";
  }

  const shortDescription = values.shortDescription.trim();
  if (!shortDescription) {
    errors.shortDescription = "Vui lòng nhập mô tả ngắn.";
  } else if (shortDescription.length > 500) {
    errors.shortDescription = "Mô tả ngắn tối đa 500 ký tự.";
  }
  if (values.description.trim().length > 5000) {
    errors.description = "Mô tả chi tiết tối đa 5000 ký tự.";
  }
  if (values.imageKey && !isAffiliateArtworkKey(values.imageKey)) {
    errors.imageKey = "Ảnh minh hoạ không hợp lệ.";
  }

  const imageUrl = values.imageUrl.trim();
  if (imageUrl) {
    if (imageUrl.length > 2000) {
      errors.imageUrl = "URL ảnh tối đa 2000 ký tự.";
    } else if (!isHttpsUrl(imageUrl)) {
      errors.imageUrl = "URL ảnh phải là địa chỉ HTTPS hợp lệ.";
    }
  }

  const affiliateUrl = values.affiliateUrl.trim();
  if (!affiliateUrl) {
    errors.affiliateUrl = "Vui lòng nhập liên kết tiếp thị.";
  } else if (affiliateUrl.length > 2000) {
    errors.affiliateUrl = "Liên kết tiếp thị tối đa 2000 ký tự.";
  } else if (!isHttpsUrl(affiliateUrl)) {
    errors.affiliateUrl = "Liên kết tiếp thị phải là URL HTTPS hợp lệ.";
  } else if (
    provider &&
    !hostMatchesAllowedDomains(affiliateUrl, provider.allowedDomains)
  ) {
    errors.affiliateUrl = `Tên miền liên kết phải thuộc danh sách cho phép của nhà cung cấp (${provider.allowedDomains}).`;
  }

  const original = parseVndInput(values.priceOriginal);
  if (original.error) {
    errors.priceOriginal = original.error.replace(
      "Chỉ nhập số tiền VND bằng chữ số.",
      "Giá gốc chỉ nhập số tiền VND bằng chữ số.",
    );
  }
  const sale = parseVndInput(values.priceSale);
  if (sale.error) {
    errors.priceSale = sale.error.replace(
      "Chỉ nhập số tiền VND bằng chữ số.",
      "Giá bán chỉ nhập số tiền VND bằng chữ số.",
    );
  }
  if (
    !original.error &&
    !sale.error &&
    original.value !== null &&
    sale.value !== null &&
    sale.value > original.value
  ) {
    errors.priceSale = "Giá bán không được lớn hơn giá gốc.";
  }

  const commission = parseCommissionInput(values.commissionRate);
  if (commission.error) {
    errors.commissionRate = commission.error;
  }

  const reason = values.reason.trim();
  if (!reason) {
    errors.reason = "Vui lòng nhập lý do Flushy gợi ý.";
  } else if (reason.length > 300) {
    errors.reason = "Lý do gợi ý tối đa 300 ký tự.";
  }

  if (values.ctaLabel.trim().length > 60) {
    errors.ctaLabel = "Nhãn nút tối đa 60 ký tự.";
  }

  if (!AFFILIATE_STATUS_OPTIONS.includes(values.status)) {
    errors.status = "Trạng thái sản phẩm không hợp lệ.";
  }

  const orderError = validateDisplayOrder(values.displayOrder);
  if (orderError) {
    errors.displayOrder = orderError;
  }

  if (values.startsAt.trim() && !fromLocalDateTimeInput(values.startsAt)) {
    errors.startsAt = "Thời gian bắt đầu không hợp lệ.";
  }
  if (values.endsAt.trim() && !fromLocalDateTimeInput(values.endsAt)) {
    errors.endsAt = "Thời gian kết thúc không hợp lệ.";
  }
  if (!errors.startsAt && !errors.endsAt) {
    const startsAt = fromLocalDateTimeInput(values.startsAt);
    const endsAt = fromLocalDateTimeInput(values.endsAt);
    if (startsAt && endsAt && endsAt <= startsAt) {
      errors.endsAt = "Thời gian kết thúc phải sau thời gian bắt đầu.";
    }
  }

  return errors;
}

export function affiliateProductFormToPayload(
  values: AffiliateProductFormValues,
): AffiliateProductWritePayload {
  const original = parseVndInput(values.priceOriginal);
  const sale = parseVndInput(values.priceSale);
  const commission = parseCommissionInput(values.commissionRate);
  return {
    categoryId: values.categoryId,
    providerId: values.providerId,
    name: values.name.trim(),
    slug: optionalText(values.slug),
    shortDescription: values.shortDescription.trim(),
    description: optionalText(values.description),
    imageKey: values.imageKey || null,
    imageUrl: optionalText(values.imageUrl),
    affiliateUrl: values.affiliateUrl.trim(),
    priceOriginal: original.value,
    priceSale: sale.value,
    commissionRate: commission.value,
    reason: values.reason.trim(),
    ctaLabel: optionalText(values.ctaLabel),
    featured: values.featured,
    displayOrder: parseDisplayOrder(values.displayOrder),
    status: values.status,
    startsAt: fromLocalDateTimeInput(values.startsAt),
    endsAt: fromLocalDateTimeInput(values.endsAt),
  };
}
