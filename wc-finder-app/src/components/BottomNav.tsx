import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUnreadCount } from "../stores/notifications";
import { colors, fonts } from "../theme";

export type TabKey = "home" | "favorites" | "notifications" | "profile";

// Kawaii bottom nav: rounded-24 floating bar, pill active (aqua soft +
// deep-teal glyph), toy-like center check-in button. 44pt+ tap targets.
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
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={t.label}
      >
        <View style={[styles.tabBody, on && styles.tabBodyOn, { borderRadius: 20 }]}>
          <View style={styles.glyphWrap}>
            <Text style={[styles.glyph, on && styles.glyphOn]}>{t.glyph}</Text>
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
        accessibilityRole="button"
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
    borderTopColor: "#D9ECEA",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    // Bóng teal mềm tách khỏi nội dung, giống tab bar native.
    shadowColor: "#087F83",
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
    paddingVertical: 4,
    minHeight: 56,
  },
  // Khối tab: pill aqua khi active, trong suốt khi inactive.
  tabBody: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minWidth: 68,
    maxWidth: "100%",
    minHeight: 52,
    flexShrink: 1,
    borderWidth: 0,
    borderColor: colors.line,
    backgroundColor: "transparent",
  },
  tabBodyOn: {
    backgroundColor: colors.accentSoft,
    borderColor: "rgba(25,184,176,0.25)",
    borderWidth: 1,
    // Phát sáng cùng tông aqua nhẹ.
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 2,
  },
  glyph: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 22,
    lineHeight: 26,
    color: colors.muted,
  },
  glyphOn: { color: colors.primaryDark, fontWeight: "700", fontFamily: fonts.bold },
  // Bọc glyph để gắn badge số chưa đọc ở góc trên-phải.
  glyphWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  // Badge deep-teal để chữ trắng 11px đủ tương phản.
  badge: {
    position: "absolute",
    top: -6,
    right: -16,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primaryDeep,
    borderWidth: 1,
    borderColor: "#FFFFFF",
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
    color: "#FFFFFF",
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  // Nút + trung tâm: khối đồ chơi teal nổi, viền trắng dày.
  checkinWrap: { alignItems: "center", justifyContent: "center", gap: 4 },
  checkinBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -26,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    shadowColor: "#087F83",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  checkinGlyph: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 30,
    lineHeight: 32,
    color: "#FFFFFF",
    fontWeight: "700",
    fontFamily: fonts.bold,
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
