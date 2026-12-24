import { useEffect, useState } from "react";
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUnreadCount } from "../stores/notifications";
import { ArtIcon } from "./ArtIcon";
import type { ArtIconName } from "../assets/iconArtSource";
import { colors, fonts, outline } from "../theme";

export type TabKey = "home" | "favorites" | "notifications" | "profile";

// Chiều cao phần nội dung của bar (CHƯA kể safe-area đáy), đo trên máy thật
// 520dpi. Nav giờ là overlay absolute trên body full-màn: màn nào có nội dung
// sát đáy thì đệm thêm BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8) để
// không bị nav che.
export const BOTTOM_NAV_HEIGHT = 88;

// Kawaii bottom nav: rounded-24 floating bar, pill active (aqua soft),
// icon 3D bóng bẩy cùng họ illustration, toy-like center check-in button.
// Tab inactive hạ opacity để vẫn phân cấp rõ tab đang chọn.
const TABS: { key: TabKey; label: string; icon: ArtIconName }[] = [
  { key: "home", label: "Trang chủ", icon: "home" },
  { key: "favorites", label: "Yêu thích", icon: "heart" },
  { key: "notifications", label: "Thông báo", icon: "bell" },
  { key: "profile", label: "Cá nhân", icon: "user" },
];

export function BottomNav({
  active,
  onChange,
  onCheckin,
}: {
  active: TabKey;
  onChange: (tab: TabKey) => void;
  onCheckin: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Badge chưa đọc lấy từ trung tâm noti (mock + toast live).
  const unread = useUnreadCount();

  // Manifest dùng adjustResize: cửa sổ co lại khi bàn phím mở nên thanh tab
  // (nằm cuối cửa sổ) bị "đẩy" lên nổi trên bàn phím, đè lên sheet đang
  // nhập liệu. Ẩn hẳn nav khi bàn phím hiện — hành vi tab bar chuẩn.
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardUp(true));
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setKeyboardUp(false));
    return () => {
      show.remove();
      hideSub.remove();
    };
  }, []);

  if (keyboardUp) return null;

  const renderTab = (t: (typeof TABS)[number]) => {
    const on = t.key === active;
    const showBadge = t.key === "notifications" && unread > 0;
    return (
      <TouchableOpacity
        key={t.key}
        onPress={() => onChange(t.key)}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={styles.item}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={t.label}
      >
        <View style={[styles.tabBody, on && styles.tabBodyOn, { borderRadius: 20 }]}>
          <View style={styles.glyphWrap}>
            <ArtIcon
              name={t.icon}
              size={26}
              style={!on ? styles.tabIconOff : undefined}
            />
            {showBadge && (
              <View style={styles.badge}>
                <Text style={styles.badgeText} numberOfLines={1} ellipsizeMode="clip">
                  {unread > 9 ? "9+" : String(unread)}
                </Text>
              </View>
            )}
          </View>
          <Text
            numberOfLines={1}
            ellipsizeMode="clip"
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={[styles.label, on && styles.labelOn]}
          >
            {t.label}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.host}>
      <View
        style={[
          styles.bar,
          {
            paddingBottom: Math.max(insets.bottom, 8),
            paddingLeft: Math.max(insets.left, 4),
            paddingRight: Math.max(insets.right, 4),
          },
        ]}
      >
        {/* Nền bar tách thành layer riêng: view có background bo góc + elevation
            sẽ clip phần nút + trồi lên trên (Android), nên phần nền không được
            chứa nút. */}
        <View pointerEvents="none" style={styles.barSkin} />
        {TABS.slice(0, 2).map(renderTab)}

        {/* Slot giữa: giữ layout label (như các tab khác) — FAB thật render
            absolute phía trên, không thể đặt trong bar vì Android Fabric clip
            children ở mép container nên nút trồi lên sẽ bị cắt phẳng. */}
        <View
          style={styles.item}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <View style={styles.checkinWrap}>
            <View style={styles.checkinSpacer} />
            <Text
              numberOfLines={1}
              ellipsizeMode="clip"
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[styles.label, styles.checkinLabel]}
            >
              Check-in
            </Text>
          </View>
        </View>

        {TABS.slice(2).map(renderTab)}
      </View>

      {/* Nút giữa (nhân vật Flushy cầm máy ảnh): mở màn check-in (chụp ảnh +
          nhập thông tin toilet). Absolute trong wrapper (top 0 + wrapper
          paddingTop FAB_PROTRUDE): toàn bộ nút nằm trong biên wrapper nên
          không bị clip, phần trên vẫn trồi khỏi bar đúng thiết kế. */}
      <TouchableOpacity
        onPress={onCheckin}
        activeOpacity={0.8}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={styles.fabAbs}
        accessibilityRole="button"
        accessibilityLabel="Check-in toilet mới"
      >
        <View style={styles.checkinBtn}>
          <ArtIcon name="checkin" size={48} />
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  // Nav nổi trên nội dung (overlay): body của MainTabs phủ toàn màn hình,
  // bar neo đáy tuyệt đối -> bản đồ Home chạy xuống hết màn hình và nằm
  // phía sau nav. Wrapper vẫn giữ FAB (absolute top 0) trong biên.
  // paddingTop = phần FAB trồi lên khỏi mép bar (host cao lên, bar vẫn neo
  // đáy) — thiếu padding này thì FAB chìm ngang mép bar, nhìn như bị cắt.
  // zIndex cao: Android/Fabric cần nó để thắng lớp map trong cây bên cạnh.
  host: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 10, paddingTop: 22 },
  // Bar giờ chỉ lo layout (row + padding), không background/bo góc/shadow.
  bar: {
    flexDirection: "row",
    paddingTop: 4,
  },
  // Nền trắng bo góc + bóng đổ nằm trong layer absolute fill phía sau.
  barSkin: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    // Bóng teal mềm tách khỏi nội dung, giống tab bar native.
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 8,
  },
  // Mỗi tab chia đều 1/4 màn hình -> luôn fit mọi kích thước.
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 2,
    minHeight: 52,
  },
  // Khối tab: pill aqua khi active, trong suốt khi inactive.
  // Border luôn 1px (transparent khi inactive) để active không nhảy 2px.
  tabBody: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    minWidth: 60,
    maxWidth: "100%",
    minHeight: 46,
    flexShrink: 1,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "transparent",
  },
  tabBodyOn: {
    backgroundColor: colors.accentSoft,
    borderColor: outline.aqua25,
    // Phát sáng cùng tông aqua nhẹ.
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 2,
  },
  // Bọc icon để gắn badge số chưa đọc ở góc trên-phải.
  glyphWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    width: 28,
    height: 28,
  },
  // Tab chưa chọn: icon 3D giảm opacity để tab active nổi bật rõ.
  tabIconOff: { opacity: 0.5 },
  // Badge deep-teal để chữ trắng 11px đủ tương phản.
  badge: {
    position: "absolute",
    top: -7,
    right: -13,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primaryDeep,
    borderWidth: 1,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 11,
    lineHeight: 14,
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  // Nút giữa: khối đồ chơi teal nổi, viền trắng dày, chứa mascot 3D.
  checkinWrap: { alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 6 },
  // Khớp chiều cao glyphWrap (28dp) + paddingVertical (6dp) của tabBody
  // để nhãn "Check-in" nằm ngang hàng với 4 tab bên cạnh và cách FAB 6dp.
  checkinSpacer: { width: 60, height: 28 },
  checkinLabel: {
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  // FAB nằm trên cùng wrapper: absolute -> không tham gia layout, không bị
  // container bar clip; top 0 nằm trong vùng paddingTop của host.
  fabAbs: { position: "absolute", top: 0, alignSelf: "center" },
  checkinBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  label: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    fontWeight: "500",
    fontFamily: fonts.medium,
    flexShrink: 0,
  },
  labelOn: {
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
});
