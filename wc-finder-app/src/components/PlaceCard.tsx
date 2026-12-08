import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, fonts, spacing } from "../theme";
import type { NearbyToilet } from "../types";
import { formatDistance } from "../utils/format";
import { getPlaceIcon, placeCategoryLabel } from "../utils/placeIcon";
import { MarkerGlyph } from "./markerArt";
import { PopHeart } from "./ui";

// Kawaii place card: rounded-20 white toy card, soft teal shadow,
// pastel icon tile, distance bubble (aqua/orange/red theo phút đi bộ).
export function PlaceCard({
  toilet,
  onPress,
  isFavorite,
  onToggleFavorite,
}: {
  toilet: NearbyToilet;
  onPress: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  const icon = getPlaceIcon(toilet.toilet_type, toilet.name);
  const bubble = bubbleFor(toilet.walking_minutes, toilet.distance_meters);
  const displayName = toilet.name ?? "Nhà vệ sinh công cộng";
  // OSM hay trả address = tên chuỗi (vd "Circle K"); đừng lặp lại dưới tiêu đề.
  const showAddress =
    !!toilet.address &&
    toilet.address.trim().toLowerCase() !== displayName.trim().toLowerCase();
  // Brand label trùng tên điểm (vd "Circle K") thì hiện danh mục trơn.
  const subLabel =
    icon.label.trim().toLowerCase() === displayName.trim().toLowerCase()
      ? placeCategoryLabel(toilet.toilet_type)
      : icon.label;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.card}>
      <View style={[styles.photo, { backgroundColor: tileFor(toilet.toilet_type) }]}>
        <MarkerGlyph kind={toilet.toilet_type} size={40} />
        {onToggleFavorite && (
          <TouchableOpacity onPress={onToggleFavorite} hitSlop={12} style={styles.heart}>
            <PopHeart
              active={!!isFavorite}
              style={[styles.heartText, isFavorite && styles.heartOn]}
            />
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
        <Text style={styles.sub} numberOfLines={1}>
          {toilet.is_free ? "Miễn phí · " : ""}
          {subLabel}
        </Text>
        <View style={styles.meta}>
          <View style={styles.ratingPill}>
            <Text style={styles.rating} numberOfLines={1}>
              {toilet.rating != null
                ? `★ ${toilet.rating}${toilet.review_count != null ? ` (${toilet.review_count})` : ""}`
                : "★ Mới"}
            </Text>
          </View>
          {toilet.open_now != null && (
            <View style={styles.statusPill}>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: toilet.open_now ? colors.open : colors.closed,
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
              {bubble.label} · {formatDistance(toilet.distance_meters)}
            </Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// Distance bubble theo spec: "2 min" aqua, "5 min" cam, "12 min" đỏ.
function bubbleFor(
  walkingMinutes: number,
  distanceMeters: number,
): {
  label: string;
  bg: string;
  fg: string;
} {
  const min = Math.max(1, Math.round(walkingMinutes || distanceMeters / 80));
  if (min <= 3) return { label: `${min} min`, bg: colors.chip, fg: colors.primaryDark };
  if (min <= 8) return { label: `${min} min`, bg: colors.amberBg, fg: colors.amber };
  return { label: `${min} min`, bg: colors.roseBg, fg: colors.error };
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
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  photo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.9)",
  },
  heart: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 28,
    height: 28,
    borderRadius: 14,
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
  heartText: {
    fontSize: 14,
    color: colors.muted,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  heartOn: { color: colors.danger },
  info: { flex: 1, minWidth: 0, flexShrink: 1, justifyContent: "center", gap: 4 },
  name: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    flexShrink: 1,
  },
  address: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.muted,
    flexShrink: 1,
  },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, flexShrink: 1 },
  meta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  ratingPill: {
    backgroundColor: colors.amberBg,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  rating: {
    fontFamily: fonts.bold,
    color: colors.amber,
    fontSize: 12,
    flexShrink: 1,
    minWidth: 0,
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
    fontSize: 12,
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
    fontSize: 12,
    flexShrink: 0,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
