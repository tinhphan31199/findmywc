import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, fonts, spacing } from "../theme";
import type { NearbyToilet } from "../types";
import { formatDistance } from "../utils/format";
import { getPlaceIcon } from "../utils/placeIcon";
import { PlaceGlyph } from "./icons";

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
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.card}>
      <View style={[styles.photo, { backgroundColor: tileFor(toilet.toilet_type) }]}>
        <PlaceGlyph kind={toilet.toilet_type} size={40} />
        {onToggleFavorite && (
          <TouchableOpacity onPress={onToggleFavorite} hitSlop={10} style={styles.heart}>
            <Text style={[styles.heartText, isFavorite && styles.heartOn]}>
              {isFavorite ? "♥︎" : "♡︎"}
            </Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {toilet.name ?? "Nhà vệ sinh công cộng"}
        </Text>
        {toilet.address ? (
          <Text style={styles.address} numberOfLines={1}>
            {toilet.address}
          </Text>
        ) : null}
        <Text style={styles.sub} numberOfLines={1}>
          {toilet.is_free ? "Miễn phí · " : ""}
          {icon.label}
        </Text>
        <View style={styles.meta}>
          <View style={styles.ratingPill}>
            <Text style={styles.rating} numberOfLines={1}>
              {toilet.rating != null ? `★ ${toilet.rating}` : "★ Mới"}
            </Text>
          </View>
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
  if (min <= 3) return { label: `${min} min`, bg: "#DFF6F4", fg: "#087F83" };
  if (min <= 8) return { label: `${min} min`, bg: "#FFF1C4", fg: "#B25E09" };
  return { label: `${min} min`, bg: "#FFE1E1", fg: "#D64545" };
}

// Tile pastel cố định theo loại điểm — cùng bảng với ToiletMarker
// để card trong list và pin trên bản đồ luôn đồng màu.
function tileFor(kind: string | null | undefined): string {
  switch (kind) {
    case "CONVENIENCE_STORE":
      return "#FFE3C2";
    case "SUPERMARKET":
      return "#DBF1FD";
    case "MALL":
      return "#E2D9FD";
    case "DEPARTMENT_STORE":
      return "#FFD9E6";
    case "PRIVATE":
      return "#DFF3E7";
    case "PUBLIC":
    default:
      return "#DFF6F4";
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
    borderColor: "#D9ECEA",
    shadowColor: "#087F83",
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
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#087F83",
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
    backgroundColor: "#FFF6E3",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  rating: {
    fontFamily: fonts.bold,
    color: "#B25E09",
    fontSize: 12,
    flexShrink: 1,
    minWidth: 0,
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
