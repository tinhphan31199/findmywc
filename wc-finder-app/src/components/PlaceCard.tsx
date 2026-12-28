import { memo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CARD_BG_ART, placeCardBgKey } from "../assets/cardBgSource";
import { colors, fonts, outline, shadow, spacing, type } from "../theme";
import type { NearbyToilet } from "../types";
import { displayPlaceName, distanceBubble, formatDistance } from "../utils/format";
import { getPlaceIcon, placeCategoryLabel } from "../utils/placeIcon";
import { ArtIcon } from "./ArtIcon";
import { CardBg } from "./CardBg";
import { MarkerGlyph } from "./markerArt";
import { PopHeart } from "./ui";

// Kawaii place card: rounded-20 white toy card, soft teal shadow,
// pastel icon tile, distance bubble (aqua/orange/red theo phút đi bộ).
export const PlaceCard = memo(function PlaceCard({
  toilet,
  onPress,
  isFavorite,
  onToggleFavorite,
  etaMinutes,
}: {
  toilet: NearbyToilet;
  onPress: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  /** Phút lái xe ước tính (Goong Distance Matrix); bỏ trống nếu chưa có. */
  etaMinutes?: number;
}) {
  const icon = getPlaceIcon(toilet.toilet_type, toilet.name);
  const bg = CARD_BG_ART[placeCardBgKey(toilet.toilet_type)];
  const bubble = distanceBubble(
    etaMinutes ?? toilet.walking_minutes,
    toilet.distance_meters,
  );
  const isFar = bubble.label.endsWith(" km");
  const bubbleLabel =
    etaMinutes != null && etaMinutes <= 240 && toilet.distance_meters < 20000
      ? `🚗 ${Math.max(1, Math.round(etaMinutes))} phút`
      : bubble.label.replace(/ min$/, " phút");
  const displayName = displayPlaceName(toilet.name);
  const rating = toilet.rating != null ? Number(toilet.rating) : null;
  const reviewCount =
    toilet.review_count != null ? Number(toilet.review_count) : null;
  const ratingText =
    rating != null && Number.isFinite(rating)
      ? `${rating.toFixed(1)}${
          reviewCount != null && Number.isFinite(reviewCount)
            ? ` (${reviewCount.toLocaleString("vi-VN")})`
            : ""
        }`
      : "Mới";
  const showAddress =
    !!toilet.address &&
    toilet.address.trim().toLowerCase() !== displayName.trim().toLowerCase();
  const category = placeCategoryLabel(toilet.toilet_type);
  const iconLabel = icon.label.trim().toLowerCase();
  const subLabel =
    iconLabel === category.toLowerCase() ||
    iconLabel === displayName.trim().toLowerCase()
      ? category
      : `${category} · ${icon.label}`;
  const subLineText = showAddress ? `${subLabel} · ${toilet.address}` : subLabel;
  const contextParts = [toilet.ward, toilet.landmarks]
    .map((value) => value?.trim() ?? "")
    .filter(
      (part, index, arr) =>
        !!part &&
        !subLineText.toLowerCase().includes(part.toLowerCase()) &&
        arr.findIndex((value) => value.toLowerCase() === part.toLowerCase()) ===
          index,
    );
  const contextLine = contextParts.join(" · ");
  const a11yContext = [toilet.ward, toilet.landmarks]
    .map((value) => value?.trim() ?? "")
    .filter(
      (part, index, arr) =>
        !!part &&
        arr.findIndex((value) => value.toLowerCase() === part.toLowerCase()) ===
          index,
    )
    .join(", ");
  const distanceText = isFar
    ? formatDistance(toilet.distance_meters)
    : `${bubbleLabel} · ${formatDistance(toilet.distance_meters)}`;
  const a11yLabel = [
    displayName,
    subLabel,
    a11yContext || null,
    distanceText,
    toilet.is_free ? "Miễn phí" : null,
    toilet.open_now === true ? "Đang mở" : toilet.open_now === false ? "Đã đóng" : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
    >
      <CardBg source={bg.source} dim />
      <View style={[styles.photo, { backgroundColor: tileFor(toilet.toilet_type) }]}>
        <MarkerGlyph kind={toilet.toilet_type} size={40} />
      </View>
      <View style={styles.info}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {displayName}
          </Text>
          {onToggleFavorite && (
            <TouchableOpacity
              onPress={onToggleFavorite}
              hitSlop={10}
              style={styles.heart}
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích"}
            >
              <PopHeart active={!!isFavorite} size={22} />
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.subLine} numberOfLines={1}>
          {subLineText}
        </Text>
        {contextLine ? (
          <Text style={styles.contextLine} numberOfLines={1}>
            {contextLine}
          </Text>
        ) : null}
        <View style={styles.meta}>
          <View style={[styles.bubble, { backgroundColor: bubble.bg }]}>
            <Text style={[styles.bubbleText, { color: bubble.fg }]} numberOfLines={1}>
              {distanceText}
            </Text>
          </View>
          <View style={styles.ratingInline}>
            <ArtIcon name="star" size={15} />
            <Text style={styles.rating} numberOfLines={1}>
              {ratingText}
            </Text>
          </View>
          {toilet.open_now != null && (
            <View style={styles.statusInline}>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: toilet.open_now ? colors.open : colors.error,
                  },
                ]}
              />
              <Text style={styles.statusText} numberOfLines={1}>
                {toilet.open_now ? "Mở" : "Đóng"}
              </Text>
            </View>
          )}
          {toilet.is_free ? (
            <View style={styles.tagFree}>
              <Text style={styles.tagFreeText} numberOfLines={1}>
                Miễn phí
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
});

// Tile pastel cố định theo loại điểm — cùng bảng với ToiletMarker
// để card trong list và pin trên bản đồ luôn đồng màu.
function tileFor(kind: string | null | undefined): string {
  switch ((kind ?? "").trim().toUpperCase()) {
    case "CONVENIENCE_STORE":
      return colors.peach;
    case "SUPERMARKET":
      return colors.skySoft;
    case "MALL":
      return colors.lilac;
    case "DEPARTMENT_STORE":
      return colors.blush;
    case "GAS_STATION":
      return colors.sunny;
    case "RESTAURANT":
      return colors.peach;
    case "CAFE":
      return colors.sunny;
    case "TRANSPORT":
      return colors.skySoft;
    case "PARK":
      return colors.mintBg;
    case "HOSPITAL":
      return colors.blush;
    case "PRIVATE":
      return colors.mintBg;
    case "PUBLIC":
    case "OTHER":
    default:
      return colors.accentSoft;
  }
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow.card,
  },
  photo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 2,
    borderColor: outline.white90,
  },
  heart: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: -2,
    marginRight: -2,
  },
  info: { flex: 1, minWidth: 0, flexShrink: 1, justifyContent: "center", gap: 4 },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minWidth: 0,
  },
  name: {
    flex: 1,
    minWidth: 0,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: type.body,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    flexShrink: 1,
  },
  subLine: {
    fontFamily: fonts.regular,
    fontSize: type.caption,
    lineHeight: 16,
    color: colors.muted,
    flexShrink: 1,
  },
  contextLine: {
    fontFamily: fonts.medium,
    fontSize: type.caption,
    lineHeight: 16,
    color: colors.body,
    flexShrink: 1,
  },
  tagFree: {
    backgroundColor: colors.chip,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    flexShrink: 0,
  },
  tagFreeText: {
    fontFamily: fonts.bold,
    fontSize: type.caption,
    color: colors.primaryDark,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: 8,
    rowGap: 6,
    marginTop: 4,
  },
  ratingInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  rating: {
    fontFamily: fonts.bold,
    color: colors.amber,
    fontSize: type.caption,
    flexShrink: 0,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  statusInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statusText: {
    fontFamily: fonts.semiBold,
    fontSize: type.caption,
    color: colors.body,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  bubble: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  bubbleText: {
    fontFamily: fonts.bold,
    fontSize: type.caption,
    flexShrink: 0,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
