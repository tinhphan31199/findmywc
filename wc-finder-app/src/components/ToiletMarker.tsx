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
        <Text style={[styles.icon, focused && styles.iconFocused]}>
          {icon.emoji}
        </Text>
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
  // Android đo khổ view marker 1 lần: phải có width cố định + overflow
  // visible, nếu không badge chữ dài sẽ làm view bị cắt nửa bên phải.
  // Tuyệt đối không dùng transform scale ở dot (view scale tràn bounds
  // là Android cắt ngay) — selected/focused đổi width/height thật.
  wrap: { alignItems: "center" },
  dot: {
    width: 34,
    height: 34,
    // Android: radius phải = đúng 1/2 cạnh. Số quá lớn (99/999) kèm
    // borderWidth sẽ bo méo thành bầu dục.
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  selected: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  focused: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    shadowColor: "#0284c7",
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  icon: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    // Khung cố định = lòng vòng tròn (34 - 2*border): emoji Android dùng
    // font fallback nên số đo cao hơn iOS, không khung là tràn khỏi dot.
    width: 30,
    height: 30,
    color: "#ffffff",
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    fontSize: 16,
    lineHeight: 20,
  },
  iconFocused: { fontSize: 19, lineHeight: 24 },
  badge: {
    marginTop: 2,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
    maxWidth: 72,
    alignSelf: "center",
    alignItems: "center",
  },
  badgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    fontFamily: fonts.bold,
    flexShrink: 1,
  },
});
