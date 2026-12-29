import type { ToiletDetail } from "../types";
import { openLabel, timeAgo, verificationLabel } from "./format";
import { placeCategoryLabel } from "./placeIcon";

export interface NavigationPlaceInfo {
  photos: string[];
  address: string | null;
  ratingText: string;
  hoursText: string;
  categoryLabel: string;
  feeLabel: string;
  hasParking: boolean | null;
  parkingLabel: string;
  genderLabel: string | null;
  amenitiesText: string | null;
  verificationText: string;
  openNow: boolean | null;
}

export function getNavigationPlaceInfo(detail: ToiletDetail): NavigationPlaceInfo {
  const photos = Array.isArray(detail.photos)
    ? Array.from(new Set(detail.photos
      .map((url) => (typeof url === "string" ? url.trim() : ""))
      .filter((url) => /^https?:\/\//i.test(url))))
    : [];
  const rating = detail.rating != null ? Number(detail.rating) : NaN;
  const reviews = Math.max(0, Number(detail.review_count) || 0);
  const order = detail.opening_hours?.trim() || "";
  const verified = verificationLabel(detail.verification?.status ?? "UNVERIFIED");
  const verifiedAgo = timeAgo(detail.verification?.last_verified_at);
  const features = detail.features;
  const amenities = [
    features?.wheelchair === true && "Xe lăn",
    features?.baby_changing === true && "Chỗ thay tã",
    features?.bidet === true && "Vòi xịt",
    features?.shower === true && "Vòi sen",
  ].filter((label): label is string => Boolean(label));
  return {
    photos,
    address: detail.address?.trim() || null,
    ratingText: Number.isFinite(rating)
      ? `${rating.toFixed(1)} · ${reviews.toLocaleString("vi-VN")} lượt đánh giá`
      : "Mới · chưa có đánh giá",
    hoursText: `${openLabel(detail.open_now)}${order ? ` · ${order}` : ""}`,
    categoryLabel: placeCategoryLabel(detail.toilet_type),
    feeLabel: detail.is_free === true ? "Miễn phí" : detail.is_free === false ? "Có phí" : "Chưa rõ phí",
    hasParking: detail.has_parking === true ? true : detail.has_parking === false ? false : null,
    parkingLabel: detail.has_parking === true
      ? "Có thể gửi xe"
      : detail.has_parking === false
        ? "Không thể gửi xe"
        : "Chưa rõ gửi xe",
    genderLabel: (() => {
      const gender = (detail.gender ?? "").trim().toLowerCase();
      return gender === "male" ? "Nam" : gender === "female" ? "Nữ" : gender === "unisex" ? "Unisex" : null;
    })(),
    amenitiesText: amenities.length > 0 ? amenities.join(" · ") : null,
    verificationText: verifiedAgo ? `${verified} · ${verifiedAgo}` : verified,
    openNow: detail.open_now,
  };
}
