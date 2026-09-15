import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "../theme";
import { formatDistance } from "../utils/format";
import { statusColor } from "../utils/format";
import type { NearbyToilet } from "../types";

// Spec section 17: custom marker with distance, color by real state.
export const ToiletMarker = memo(function ToiletMarker({
  toilet,
  selected,
}: {
  toilet: NearbyToilet;
  selected: boolean;
}) {
  const color = statusColor(toilet);
  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.dot,
          { backgroundColor: color },
          selected && styles.selected,
        ]}
      >
        <Text style={styles.icon}>WC</Text>
      </View>
      <View style={[styles.badge, { borderColor: color }]}>
        <Text style={[styles.badgeText, { color }]} numberOfLines={1}>
          {formatDistance(toilet.distance_meters)}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  dot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  selected: { transform: [{ scale: 1.25 }] },
  icon: { color: "#ffffff", fontWeight: "800", fontSize: 11 },
  badge: {
    marginTop: 2,
    backgroundColor: "#ffffff",
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: { fontSize: 10, fontWeight: "700" },
});
