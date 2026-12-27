import { memo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { colors, fonts, scrim, type } from "../theme";
import { distanceBubble, statusColor } from "../utils/format";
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
  scale = 1,
  tipped = false,
}: {
  toilet: NearbyToilet;
  selected: boolean;
  focused?: boolean;
  scale?: number;
  tipped?: boolean;
}) {
  const color = focused ? colors.seaBlue : statusColor(toilet);
  const bubble = distanceBubble(toilet.walking_minutes, toilet.distance_meters);
  const picked = selected || focused;
  const glyphBase = focused ? 28 : 24;
  // Thu nhỏ pin khi zoom gần (HomeScreen tính theo nấc zoom): đổi
  // width/height thật thay vì transform — Android snapshot Marker thành
  // bitmap, transform scale làm lệch anchor/vỡ ảnh (xem chú thích wrap).
  const shrunk = scale !== 1;
  const sz = (n: number, min = 1) => (shrunk ? Math.max(min, Math.round(n * scale)) : n);
  const tileSize = sz(focused ? 60 : selected ? 54 : 46, 30);
  const glyphSize = sz(glyphBase, 16);
  // Nền padding xanh khi tooltip hiện: đệm quanh tile (pad mỗi bên), vẽ
  // TRƯỚC toy nên nằm dưới — awning/badge vẫn nổi trên nền, không bị che.
  const tipPad = sz(7, 4);
  const tipPadSize = tileSize + tipPad * 2;
  return (
    // collapsable={false}: Fabric flatten root sẽ khiến MapLibre Android chỉ
    // lấy child cuối (bóng đổ) làm bitmap annotation.
    <View style={styles.wrap} collapsable={false}>
      {tipped && (
        <View
          style={[
            styles.tipPad,
            {
              // wrap: width 84, paddingTop 19 — canh nền đúng tâm tile.
              top: 19 - tipPad,
              left: (84 - tipPadSize) / 2,
              width: tipPadSize,
              height: tipPadSize,
              borderRadius: sz(focused ? 22 : selected ? 20 : 17, 12) + tipPad,
            },
          ]}
        />
      )}
      {/* Toy house: mái hiên trạng thái + thân tile pastel + bóng đổ. */}
      <View
        style={[
          styles.toy,
          { backgroundColor: tileForGlyph(toilet.toilet_type) },
          { borderColor: picked ? colors.primaryDark : colors.surface },
          selected && !focused && styles.selected,
          focused && styles.focused,
          shrunk && {
            width: tileSize,
            height: tileSize,
            borderRadius: sz(focused ? 22 : selected ? 20 : 17, 12),
            borderWidth: sz(picked ? 4 : 3, 2),
          },
        ]}
      >
        <View
          style={[
            styles.awning,
            { backgroundColor: color },
            shrunk && {
              top: -sz(5, 3),
              width: sz(28, 16),
              height: sz(12, 7),
              borderRadius: sz(6, 3),
              borderWidth: sz(2, 1),
            },
          ]}
        />
        <View style={[styles.glyph, { width: glyphSize, height: glyphSize }]}>
          <MarkerGlyph kind={toilet.toilet_type} size={glyphSize} />
        </View>
      </View>
      <View
        style={[
          styles.badge,
          { backgroundColor: picked ? colors.primaryDark : bubble.bg },
          picked && { borderColor: colors.primaryDark },
          shrunk && {
            marginTop: sz(4, 2),
            paddingHorizontal: sz(8, 5),
            paddingVertical: sz(2, 1),
            maxWidth: sz(76, 60),
          },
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
      <View
        style={[
          styles.ground,
          shrunk && { width: sz(36, 24), height: sz(8, 4), borderRadius: sz(4, 2) },
        ]}
      />
    </View>
  );
});

// Tile pastel theo loại điểm — cùng bảng với PlaceCard để list
// và bản đồ có rhythm đồng bộ.
function tileForGlyph(kind: string | null | undefined): string {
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
  // Android đo khổ view marker 1 lần: wrap có width cố định 84 + overflow
  // visible, nếu không badge chữ dài sẽ làm view bị cắt nửa bên phải.
  // paddingTop 7px chứa mái hiên nhô lên (top -5 + viền 2).
  // padding trong suốt đối xứng 12px: native đo hụt N px (biểu hiện:
  // khuyết góc phải + góc dưới trên một số máy) thì chỉ ăn pixel trong
  // suốt, không ăn nội dung. Đối xứng nên anchor 0.5 vẫn trúng tâm visual.
  // Tuyệt đối không dùng transform scale/rotate — selected/focused đổi
  // width/height thật, chi tiết trang trí chỉ nhô trong biên wrap đã đo.
  wrap: { alignItems: "center", width: 84, paddingTop: 7 + 12, paddingHorizontal: 12, paddingBottom: 12 },
  // Nền xanh "nổi" quanh tile khi tooltip hiện (viền trắng kiểu sticker).
  tipPad: {
    position: "absolute",
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  // Thân nhà đồ chơi: tile pastel + viền trắng dày như viền sticker.
  // Render trong <PointAnnotation> nên Android snapshot thành bitmap: elevation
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
    fontSize: type.caption,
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
    backgroundColor: scrim.deep18,
  },
});
