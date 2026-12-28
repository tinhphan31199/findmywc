import type { ImageSourcePropType } from "react-native";
import {
  AFFILIATE_ART,
  collectionArtFor,
  isAffiliateArtKey,
} from "../assets/affiliateArtSource";

export interface AffiliateArtProduct {
  imageKey?: string | null;
  imageUrl?: string | null;
}

export interface AffiliateArtCollection {
  slug?: string | null;
  imageKey?: string | null;
}

export function formatAffiliatePrice(
  value: number | null | undefined,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  const grouped = String(Math.abs(rounded)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ".",
  );
  return `${sign}${grouped} ₫`;
}

export function affiliateDiscountPercent(
  original: number | null | undefined,
  sale: number | null | undefined,
): number | null {
  if (
    original == null ||
    sale == null ||
    !Number.isFinite(original) ||
    !Number.isFinite(sale) ||
    original <= 0 ||
    sale < 0 ||
    sale >= original
  ) {
    return null;
  }
  const percent = Math.round(((original - sale) * 100) / original);
  return percent > 0 ? percent : null;
}

export function isSafeAffiliateHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const url = raw.trim();
  if (!url || url.length > 2000) return false;
  if (/[\x00-\x20\x7f\\]/.test(url)) return false;
  if (!/^https:\/\//i.test(url)) return false;
  const rest = url.slice("https://".length);
  const authority = rest.split(/[/?#]/, 1)[0] ?? "";
  if (!authority || authority.includes("@")) return false;
  let host = authority;
  const portMatch = authority.match(/:(\d*)$/);
  if (portMatch && portMatch.index !== undefined) {
    host = authority.slice(0, portMatch.index);
    if (portMatch[1] !== "" && portMatch[1] !== "443") return false;
  }
  const labels = host.split(".");
  if (labels.length < 2) return false;
  const labelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  if (!labels.every((label) => labelPattern.test(label))) return false;
  return /[a-z]/i.test(labels[labels.length - 1] ?? "");
}

export function affiliateProductArtSource(
  product: AffiliateArtProduct,
  collection?: AffiliateArtCollection | null,
): ImageSourcePropType {
  if (isAffiliateArtKey(product.imageKey)) {
    return AFFILIATE_ART[product.imageKey].source;
  }
  if (isSafeAffiliateHttpsUrl(product.imageUrl)) {
    return { uri: product.imageUrl.trim() };
  }
  return collectionArtFor(collection ?? {}).source;
}

export function affiliateCtaLabel(label: string | null | undefined): string {
  const trimmed = (label ?? "").trim();
  return trimmed || "Xem ưu đãi";
}
