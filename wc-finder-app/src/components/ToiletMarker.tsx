import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme";
import { formatDistance } from "../utils/format";
import { statusColor } from "../utils/format";
import { getPlaceIcon } from "../utils/placeIcon";
import type { NearbyToilet } from "../types";

// Spec section 17: custom marker with distance, color by real state.
// Icon phân biệt loại điểm (🏪 tiện lợi, 🛒 siêu thị, 🏬 TTTM, 🏢 bách hóa, 🚻 WC).
// Màu dot vẫn theo trạng thái mở/đóng/verify.
// focused: WC đang được focus (từ kết quả AI) — icon to hơn + xanh biển.
export const ToiletMarker = memo(function ToiletMarker({
  toilet,
  selected,
  focused = false,
}: {
  toilet: NearbyToilet;
  selected: boolean;
  focused?: boolean;
}) {
  const color = focused ? colors.seaBlue : statusColor(toilet);
  const icon = getPlaceIcon(toilet.toilet_type, toilet.name);
  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.dot,
          { backgroundColor: color },
          selected && !focused && styles.selected,
          focused && styles.focused,
        ]}
      >
        <Text style={[styles.icon, focused && styles.iconFocused]}>{icon.emoji}</Text>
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
  focused: {
    transform: [{ scale: 1.55 }],
    borderWidth: 3,
    shadowColor: "#0284c7",
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  icon: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "800", fontFamily: fonts.extraBold, fontSize: 16, lineHeight: 20 },
  iconFocused: { fontSize: 19, lineHeight: 24 },
  badge: {
    marginTop: 2,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", fontSize: 10, lineHeight: 14, fontWeight: "700", fontFamily: fonts.bold },
});
