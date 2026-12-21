import { useEffect, useState } from "react";
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { useUnreadCount } from "../stores/notifications";
import { colors, fonts, outline } from "../theme";

export type TabKey = "home" | "favorites" | "notifications" | "profile";

// Chiều cao phần nội dung của bar (CHƯA kể safe-area đáy), đo trên máy thật
// 520dpi. Nav giờ là overlay absolute trên body full-màn: màn nào có nội dung
// sát đáy thì đệm thêm BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8) để
// không bị nav che.
export const BOTTOM_NAV_HEIGHT = 88;

type IconName = "home" | "heart" | "bell" | "user" | "plus";

// Bộ icon menu vẽ cùng một hệ: stroke 2, đầu nét bo tròn, viewBox 24 —
// thay glyph Unicode (⌂ ♥︎ ◎ ○) vì mỗi font cho một độ đậm/kích thước khác nhau.
function NavIcon({
  name,
  size = 22,
  color = colors.muted,
  strokeWidth = 2,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const stroke = {
    stroke: color,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === "home" && (
        <>
          <Path d="M3 10.2 12 3l9 7.2" {...stroke} />
          <Path
            d="M5.5 8.8V19a1.6 1.6 0 0 0 1.6 1.6h9.8A1.6 1.6 0 0 0 18.5 19V8.8"
            {...stroke}
          />
          <Path d="M10 20.6v-4.8h4v4.8" {...stroke} />
        </>
      )}
      {name === "heart" && (
        <Path
          d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"
          {...stroke}
        />
      )}
      {name === "bell" && (
        <>
          <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" {...stroke} />
          <Path d="M13.73 21a2 2 0 0 1-3.46 0" {...stroke} />
        </>
      )}
      {name === "user" && (
        <>
          <Circle cx={12} cy={7} r={4} {...stroke} />
          <Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" {...stroke} />
        </>
      )}
      {name === "plus" && (
        <Path d="M12 5v14M5 12h14" {...stroke} strokeWidth={strokeWidth} />
      )}
    </Svg>
  );
}

// Kawaii bottom nav: rounded-24 floating bar, pill active (aqua soft +
// deep-teal glyph), toy-like center check-in button. 44pt+ tap targets.
const TABS: { key: TabKey; label: string; icon: IconName }[] = [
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
            <NavIcon
              name={t.icon}
              size={22}
              color={on ? colors.primaryDark : colors.muted}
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
            {/* <Text
              numberOfLines={1}
              ellipsizeMode="clip"
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={styles.label}
            >
              Check-in
            </Text> */}
          </View>
        </View>

        {TABS.slice(2).map(renderTab)}
      </View>

      {/* Nút + ở giữa: mở màn check-in (chụp ảnh + nhập thông tin toilet).
          Absolute trong wrapper (top 0 + wrapper paddingTop FAB_PROTRUDE):
          toàn bộ nút nằm trong biên wrapper nên không bị clip, phần trên vẫn
          trồi khỏi bar đúng thiết kế. */}
      <TouchableOpacity
        onPress={onCheckin}
        activeOpacity={0.8}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={styles.fabAbs}
        accessibilityRole="button"
        accessibilityLabel="Check-in toilet mới"
      >
        <View style={styles.checkinBtn}>
          <NavIcon name="plus" size={26} color={colors.surface} strokeWidth={2.5} />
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
    width: 26,
    height: 26,
  },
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
  // Nút + trung tâm: khối đồ chơi teal nổi, viền trắng dày.
  checkinWrap: { alignItems: "center", justifyContent: "center", gap: 4 },
  // Giữ chỗ trong hàng tab để label thẳng hàng: cao 24dp = phần nút còn lại
  // trong layout cũ (56dp + marginTop -26), FAB thật render absolute.
  checkinSpacer: { width: 56, height: 24 },
  // FAB nằm trên cùng wrapper: absolute -> không tham gia layout, không bị
  // container bar clip; top 0 nằm trong vùng paddingTop của host.
  fabAbs: { position: "absolute", top: 0, alignSelf: "center" },
  checkinBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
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
