import { memo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme";
import { statusColor } from "../utils/format";
import { MarkerGlyph } from "./markerArt";
import type { NearbyToilet } from "../types";

// Spec designspec: restroom locations appear as cute 3D WC objects instead
// of conventional map pins. Distance bubbles "2 min / 5 min / 12 min"
// with aqua, orange and red status colors.
//
// Họ marker "WC toy blocks": bóng đổ elip (nổi 3D) + thân tile pastel theo
// loại điểm + mái hiên màu trạng thái thật (mở/xác minh/báo lỗi/đóng).
// Glyph Kawaii vẽ bằng View (PlaceGlyph: toilet/store/cart/mall/dept),
// thay emoji để iOS/Android render giống hệt nhau.
// focused: WC đang được focus (từ kết quả AI) — to hơn + viền deep teal.
// selected/focused: bubble đảo màu teal đậm = trạng thái "đang chọn".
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
  const bubble = bubbleStyle(toilet.walking_minutes, toilet.distance_meters);
  const picked = selected || focused;
  const glyphSize = focused ? 28 : 24;
  return (
    <View style={styles.wrap}>
      {/* Toy house: mái hiên trạng thái + thân tile pastel + bóng đổ. */}
      <View
        style={[
          styles.toy,
          { backgroundColor: tileForGlyph(toilet.toilet_type) },
          { borderColor: picked ? colors.primaryDark : colors.surface },
          selected && !focused && styles.selected,
          focused && styles.focused,
        ]}
      >
        <View style={[styles.awning, { backgroundColor: color }]} />
        <View style={[styles.glyph, { width: glyphSize, height: glyphSize }]}>
          <MarkerGlyph kind={toilet.toilet_type} size={glyphSize} />
        </View>
      </View>
      <View
        style={[
          styles.badge,
          { backgroundColor: picked ? colors.primaryDark : bubble.bg },
          picked && { borderColor: colors.primaryDark },
        ]}
      >
        <Text
          style={[styles.badgeText, { color: picked ? colors.surface : bubble.fg }]}
          numberOfLines={1}
        >
          {bubble.label}
        </Text>
      </View>
      {/* Bóng đổ elip: cảm giác đồ chơi đặt trên mặt đường. */}
      <View style={styles.ground} />
    </View>
  );
});

function bubbleStyle(
  walkingMinutes: number,
  distanceMeters: number,
): {
  label: string;
  bg: string;
  fg: string;
} {
  const min = Math.max(1, Math.round(walkingMinutes || distanceMeters / 80));
  if (min <= 3) return { label: `${min} min`, bg: colors.surface, fg: colors.primaryDark };
  if (min <= 8) return { label: `${min} min`, bg: colors.amberBg, fg: colors.amber };
  return { label: `${min} min`, bg: colors.roseBg, fg: colors.error };
}

// Tile pastel theo loại điểm — cùng bảng với PlaceCard để list
// và bản đồ có rhythm đồng bộ.
function tileForGlyph(kind: string | null | undefined): string {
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
  // Android đo khổ view marker 1 lần: wrap có width cố định 84 + overflow
  // visible, nếu không badge chữ dài sẽ làm view bị cắt nửa bên phải.
  // paddingTop 7px chứa mái hiên nhô lên (top -5 + viền 2).
  // padding trong suốt đối xứng 12px: native đo hụt N px (biểu hiện:
  // khuyết góc phải + góc dưới trên một số máy) thì chỉ ăn pixel trong
  // suốt, không ăn nội dung. Đối xứng nên anchor 0.5 vẫn trúng tâm visual.
  // Tuyệt đối không dùng transform scale/rotate — selected/focused đổi
  // width/height thật, chi tiết trang trí chỉ nhô trong biên wrap đã đo.
  wrap: { alignItems: "center", width: 84, paddingTop: 7 + 12, paddingHorizontal: 12, paddingBottom: 12 },
  // Thân nhà đồ chơi: tile pastel + viền trắng dày như viền sticker.
  // Render trong <Marker> nên Android snapshot thành bitmap: elevation
  // gây cắt/vỡ bóng -> chỉ giữ shadow cho iOS, Android để 0.
  toy: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: Platform.OS === "android" ? 0 : 5,
  },
  // Mái hiên trạng thái: thanh bo tròn gác lên mép trên (nhô 5px,
  // cùng pattern với roof dot cũ nên không vỡ measure Android).
  awning: {
    position: "absolute",
    top: -5,
    width: 28,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  selected: {
    width: 54,
    height: 54,
    borderRadius: 20,
    borderWidth: 4,
  },
  focused: {
    width: 60,
    height: 60,
    borderRadius: 22,
    borderWidth: 4,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: Platform.OS === "android" ? 0 : 7,
  },
  // Khung glyph cố định để Android đo 1 lần, không tràn/chớp.
  glyph: { alignItems: "center", justifyContent: "center" },
  badge: {
    marginTop: 4,
    borderWidth: 2,
    borderColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    maxWidth: 76,
    alignSelf: "center",
    alignItems: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: Platform.OS === "android" ? 0 : 4,
  },
  badgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    flexShrink: 1,
  },
  // Bóng đổ elip dưới chân: đồ chơi "đặt" trên mặt đường.
  ground: {
    marginTop: 2,
    width: 36,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(6,95,99,0.18)",
  },
});
