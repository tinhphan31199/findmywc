import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUnreadCount } from "../stores/notifications";
import { colors, fonts } from "../theme";

export type TabKey = "home" | "favorites" | "notifications" | "profile";

// Pen bottom nav: 17px stroke outline icons, 9pt Inter labels,
// active #2878F6 bold / inactive #7D8AA5. Monochrome text glyphs only.
const TABS: { key: TabKey; label: string; glyph: string }[] = [
  { key: "home", label: "Trang chủ", glyph: "⌂" },
  { key: "favorites", label: "Yêu thích", glyph: "♥︎" },
  { key: "notifications", label: "Thông báo", glyph: "◎" },
  { key: "profile", label: "Cá nhân", glyph: "○" },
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
      >
        <View
          style={[
            styles.tabBody,
            on && styles.tabBodyOn,
            { borderRadius: 16 },
          ]}
        >
          <View style={styles.glyphWrap}>
            <Text style={[styles.glyph, on && styles.glyphOn]}>
              {t.glyph}
            </Text>
            {showBadge && (
              <View style={styles.badge}>
                <Text
                  style={styles.badgeText}
                  numberOfLines={1}
                  ellipsizeMode="clip"
                >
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
      {TABS.slice(0, 2).map(renderTab)}

      {/* Nút + ở giữa: mở màn check-in (chụp ảnh + nhập thông tin toilet). */}
      <TouchableOpacity
        onPress={onCheckin}
        activeOpacity={0.8}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={styles.item}
        accessibilityLabel="Check-in toilet mới"
      >
        <View style={styles.checkinWrap}>
          <View style={styles.checkinBtn}>
            <Text style={styles.checkinGlyph}>+</Text>
          </View>
          <Text
            numberOfLines={1}
            ellipsizeMode="clip"
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={styles.label}
          >
            Check-in
          </Text>
        </View>
      </TouchableOpacity>

      {TABS.slice(2).map(renderTab)}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 8,
    // Bóng nhẹ tách khỏi nội dung, giống tab bar native.
    shadowColor: "#17233C",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 8,
  },
  // Mỗi tab chia đều 1/4 màn hình -> luôn fit mọi kích thước.
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 4,
    minHeight: 56,
  },
  // Khối tab: có border sẵn để không giật layout khi active/inactive.
  tabBody: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 6,
    paddingHorizontal: 8,
    minWidth: 68,
    maxWidth: "100%",
    minHeight: 52,
    flexShrink: 1,
    borderWidth: 0,
    borderColor: colors.line,
    backgroundColor: "transparent",
  },
  tabBodyOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    // Phát sáng cùng tông xanh.
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },
  glyph: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 22,
    lineHeight: 26,
    color: colors.muted,
  },
  glyphOn: { color: "#FFFFFF", fontWeight: "700" },
  // Bọc glyph để gắn badge số chưa đọc ở góc trên-phải.
  glyphWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -16,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.danger,
    borderWidth: 1,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 9,
    lineHeight: 12,
    color: "#FFFFFF",
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  // Nút + trung tâm: vòng tròn primary nổi, chữ trắng.
  checkinWrap: { alignItems: "center", justifyContent: "center", gap: 3 },
  checkinBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -22,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  },
  checkinGlyph: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 30,
    lineHeight: 32,
    color: "#FFFFFF",
    fontWeight: "700",
  },
  label: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 11,
    lineHeight: 14,
    color: colors.muted,
    fontWeight: "500",
    fontFamily: fonts.medium,
    flexShrink: 0,
  },
  labelOn: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontFamily: fonts.bold,
    // Glow nhẹ cho chữ trên nền xanh.
    textShadowColor: "rgba(255,255,255,0.6)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
});
