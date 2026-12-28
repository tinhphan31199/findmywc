export const AFFILIATE_ART = {
  AFFILIATE_HERO: {
    source: require("./art/affiliateArtSource/AFFILIATE_HERO.webp"),
    width: 1280,
    height: 720,
  },
  AFFILIATE_COLLECTION_WC: {
    source: require("./art/affiliateArtSource/AFFILIATE_COLLECTION_WC.webp"),
    width: 768,
    height: 768,
  },
  AFFILIATE_COLLECTION_TRAVEL: {
    source: require("./art/affiliateArtSource/AFFILIATE_COLLECTION_TRAVEL.webp"),
    width: 768,
    height: 768,
  },
  AFFILIATE_COLLECTION_MOTO: {
    source: require("./art/affiliateArtSource/AFFILIATE_COLLECTION_MOTO.webp"),
    width: 768,
    height: 768,
  },
  AFFILIATE_EMPTY: {
    source: require("./art/affiliateArtSource/AFFILIATE_EMPTY.webp"),
    width: 768,
    height: 768,
  },
} as const;

export type AffiliateArtKey = keyof typeof AFFILIATE_ART;

export const AFFILIATE_COLLECTION_KEYS: AffiliateArtKey[] = [
  "AFFILIATE_COLLECTION_WC",
  "AFFILIATE_COLLECTION_TRAVEL",
  "AFFILIATE_COLLECTION_MOTO",
];

const COLLECTION_FALLBACK_BY_SLUG: Record<string, AffiliateArtKey> = {
  "wc-cuu-ho": "AFFILIATE_COLLECTION_WC",
  "du-lich-2-ngay": "AFFILIATE_COLLECTION_TRAVEL",
  "phu-kien-xe-may": "AFFILIATE_COLLECTION_MOTO",
};

export function isAffiliateArtKey(value: string | null | undefined): value is AffiliateArtKey {
  return Boolean(value && Object.prototype.hasOwnProperty.call(AFFILIATE_ART, value));
}

export function affiliateArtFor(
  imageKey: string | null | undefined,
  fallbackKey: AffiliateArtKey = "AFFILIATE_COLLECTION_WC",
) {
  return isAffiliateArtKey(imageKey) ? AFFILIATE_ART[imageKey] : AFFILIATE_ART[fallbackKey];
}

export function collectionArtKeyFor(category: {
  slug?: string | null;
  imageKey?: string | null;
}): AffiliateArtKey {
  if (isAffiliateArtKey(category.imageKey)) {
    return category.imageKey;
  }
  return COLLECTION_FALLBACK_BY_SLUG[category.slug ?? ""] ?? "AFFILIATE_COLLECTION_WC";
}

export function collectionArtFor(category: {
  slug?: string | null;
  imageKey?: string | null;
}) {
  return AFFILIATE_ART[collectionArtKeyFor(category)];
}
