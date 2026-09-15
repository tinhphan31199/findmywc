import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, spacing } from "../theme";
import type { NearbyToilet } from "../types";
import { formatDistance } from "../utils/format";

// Matches pen "Place card": photo thumb, name 13/700, address 10 muted,
// ★ rating amber + distance blue.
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
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={styles.card}
    >
      <View style={styles.photo}>
        <Text style={styles.photoText}>WC</Text>
        {onToggleFavorite && (
          <TouchableOpacity
            onPress={onToggleFavorite}
            hitSlop={10}
            style={styles.heart}
          >
            <Text style={[styles.heartText, isFavorite && styles.heartOn]}>
              {isFavorite ? "♥" : "♡"}
            </Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {toilet.name ?? "Nhà vệ sinh công cộng"}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {toilet.rating != null ? (
            <Text style={styles.rating}>★ {toilet.rating.toFixed(1)} </Text>
          ) : null}
          <Text style={styles.distance}>
            {formatDistance(toilet.distance_meters)}
          </Text>
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: spacing.sm,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
  },
  photo: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  photoText: { color: colors.primary, fontWeight: "800", fontSize: 14 },
  heart: { position: "absolute", top: 2, right: 4 },
  heartText: { fontSize: 14, color: colors.muted },
  heartOn: { color: colors.danger },
  info: { flex: 1, justifyContent: "center", gap: 2 },
  name: { fontSize: 13, fontWeight: "700", color: colors.ink },
  meta: { fontSize: 10, color: colors.muted },
  rating: { color: colors.star },
  distance: { color: colors.primary },
});
