import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CARD_BG_ART, placeCardBgKey } from "../assets/cardBgSource";
import { colors, fonts, outline, shadow, spacing, type } from "../theme";
import type { NearbyToilet } from "../types";
import { displayPlaceName, distanceBubble, formatDistance } from "../utils/format";
import { getPlaceIcon, placeCategoryLabel } from "../utils/placeIcon";
import { CardBg } from "./CardBg";
import { MarkerGlyph } from "./markerArt";
import { PopHeart } from "./ui";

// Kawaii place card: rounded-20 white toy card, soft teal shadow,
// pastel icon tile, distance bubble (aqua/orange/red theo phút đi bộ).
export function PlaceCard({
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
  // ETA lái xe chỉ có nghĩa với điểm gần; kết quả ở tỉnh xa thì dùng km.
  const isFar = bubble.label.endsWith(" km");
  const bubbleLabel =
    etaMinutes != null && etaMinutes <= 240 && toilet.distance_meters < 20000
      ? `🚗 ${Math.max(1, Math.round(etaMinutes))} min`
      : bubble.label;
  const displayName = displayPlaceName(toilet.name);
  // API có thể trả rating dạng chuỗi (Decimal N(3,2) sau vòng cache JSON)
  // -> ép số trước khi format, tránh toFixed trên string.
  const rating = toilet.rating != null ? Number(toilet.rating) : null;
  const reviewCount =
    toilet.review_count != null ? Number(toilet.review_count) : null;
  const ratingText =
    rating != null && Number.isFinite(rating)
      ? `★ ${rating.toFixed(1)}${
          reviewCount != null && Number.isFinite(reviewCount)
            ? ` (${reviewCount.toLocaleString("vi-VN")})`
            : ""
        }`
      : "★ Mới";
  // OSM hay trả address = tên chuỗi (vd "Circle K"); đừng lặp lại dưới tiêu đề.
  const showAddress =
    !!toilet.address &&
    toilet.address.trim().toLowerCase() !== displayName.trim().toLowerCase();
  // Luôn hiện danh mục (WC công cộng / WC nội bộ / Cây xăng...) để người
  // dùng nhận ra loại điểm; brand chỉ nối thêm khi khác danh mục và tên.
  const category = placeCategoryLabel(toilet.toilet_type);
  const iconLabel = icon.label.trim().toLowerCase();
  const subLabel =
    iconLabel === category.toLowerCase() ||
    iconLabel === displayName.trim().toLowerCase()
      ? category
      : `${category} · ${icon.label}`;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.card}>
      <CardBg uri={bg.uri} />
      <View style={[styles.photo, { backgroundColor: tileFor(toilet.toilet_type) }]}>
        <MarkerGlyph kind={toilet.toilet_type} size={40} />
        {onToggleFavorite && (
          <TouchableOpacity
            onPress={onToggleFavorite}
            hitSlop={12}
            style={styles.heart}
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích"}
          >
            <PopHeart active={!!isFavorite} size={24} />
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {displayName}
        </Text>
        {showAddress ? (
          <Text style={styles.address} numberOfLines={1}>
            {toilet.address}
          </Text>
        ) : null}
        {/* Nhãn loại điểm bọc pill nổi như tag "Mới"/"Mở" — dễ quét hơn
            dòng chữ phụ, nhất là khi brand nối sau danh mục. */}
        <View style={styles.tagRow}>
          {toilet.is_free ? (
            <View style={[styles.tag, styles.tagFree]}>
              <Text style={[styles.tagText, styles.tagFreeText]} numberOfLines={1}>
                Miễn phí
              </Text>
            </View>
          ) : null}
          <View style={[styles.tag, { backgroundColor: tileFor(toilet.toilet_type) }]}>
            <Text style={styles.tagText} numberOfLines={1}>
              {subLabel}
            </Text>
          </View>
        </View>
        <View style={styles.meta}>
          <View style={styles.ratingPill}>
            <Text style={styles.rating} numberOfLines={1}>
              {ratingText}
            </Text>
          </View>
          {toilet.open_now != null && (
            <View style={styles.statusPill}>
              <View
                style={[
                  styles.dot,
                  {
                    // Đỏ đậm cho "đóng" (đỏ nhạt #FF7A7A chỉ ~2.5:1 trên trắng).
                    backgroundColor: toilet.open_now ? colors.open : colors.error,
                  },
                ]}
              />
              <Text style={styles.statusText} numberOfLines={1}>
                {toilet.open_now ? "Mở" : "Đóng"}
              </Text>
            </View>
          )}
          <View style={[styles.bubble, { backgroundColor: bubble.bg }]}>
            <Text style={[styles.bubbleText, { color: bubble.fg }]} numberOfLines={1}>
              {isFar
                ? formatDistance(toilet.distance_meters)
                : `${bubbleLabel} · ${formatDistance(toilet.distance_meters)}`}
            </Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// Tile pastel cố định theo loại điểm — cùng bảng với ToiletMarker
// để card trong list và pin trên bản đồ luôn đồng màu.
function tileFor(kind: string | null | undefined): string {
  switch (kind) {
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
    case "PRIVATE":
      return colors.mintBg;
    case "PUBLIC":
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
    position: "absolute",
    top: -8,
    right: -8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  info: { flex: 1, minWidth: 0, flexShrink: 1, justifyContent: "center", gap: 4 },
  name: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: type.body,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    flexShrink: 1,
  },
  address: {
    fontFamily: fonts.regular,
    fontSize: type.caption,
    color: colors.muted,
    flexShrink: 1,
  },
  tagRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  tag: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    flexShrink: 1,
    minWidth: 0,
  },
  tagText: {
    fontFamily: fonts.bold,
    fontSize: type.caption,
    color: colors.body,
    includeFontPadding: false,
    textAlignVertical: "center",
    flexShrink: 1,
  },
  // "Miễn phí" giữ màu teal thương hiệu để tách khỏi pill danh mục pastel.
  tagFree: { backgroundColor: colors.chip },
  tagFreeText: { color: colors.primaryDark },
  meta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 4 },
  ratingPill: {
    backgroundColor: colors.amberBg,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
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
  // Trạng thái mở/đóng: dot màu thật + chữ ngắn, cùng hàng trust signals.
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 0,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: {
    fontFamily: fonts.bold,
    fontSize: type.caption,
    color: colors.body,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  bubble: {
    borderRadius: 999,
    paddingHorizontal: 12,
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
