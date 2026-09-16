import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, fonts, spacing } from "../theme";
import type { NearbyToilet } from "../types";
import { formatDistance } from "../utils/format";
import { getPlaceIcon } from "../utils/placeIcon";

// Matches pen "Place card": photo 76x66 r8, name 13/700 ink,
// address 10 muted, metadata row space_between (rating amber / distance blue).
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
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={styles.card}
    >
      <View style={styles.photo}>
        <Text style={styles.photoText}>{icon.emoji}</Text>
        {onToggleFavorite && (
          <TouchableOpacity
            onPress={onToggleFavorite}
            hitSlop={10}
            style={styles.heart}
          >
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
          {toilet.is_free ? "Miễn phí · " : ""}{icon.label}
        </Text>
        <View style={styles.meta}>
          <Text style={styles.rating} numberOfLines={1}>
            {toilet.rating != null ? `★ ${toilet.rating.toFixed(1)}` : "★ --"}
          </Text>
          <Text style={styles.distance} numberOfLines={1}>
            {formatDistance(toilet.distance_meters)}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
    gap: 10,
    shadowColor: "#16345a",
    shadowOpacity: 0.09,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  photo: {
    width: 76,
    height: 66,
    borderRadius: 8,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  photoText: { color: colors.primary, fontWeight: "800", fontFamily: fonts.extraBold, fontSize: 26 },
  heart: { position: "absolute", top: 2, right: 4 },
  heartText: { fontSize: 14, color: colors.muted },
  heartOn: { color: colors.danger },
  info: { flex: 1, minWidth: 0, flexShrink: 1, justifyContent: "center", gap: 5 },
  name: {includeFontPadding: false, textAlignVertical: "center",  fontSize: 13, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, flexShrink: 1 },
  address: {fontFamily: fonts.regular,  fontSize: 10, color: colors.muted, flexShrink: 1 },
  sub: {fontFamily: fonts.regular,  fontSize: 10, color: colors.muted, flexShrink: 1 },
  meta: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  rating: {fontFamily: fonts.regular,  color: colors.star, fontSize: 10, flexShrink: 1, minWidth: 0 },
  distance: {fontFamily: fonts.regular,  color: colors.primary, fontSize: 10, flexShrink: 0 },
});
