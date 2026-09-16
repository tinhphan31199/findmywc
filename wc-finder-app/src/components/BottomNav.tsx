import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "../theme";

export type TabKey = "home" | "favorites" | "notifications" | "profile";

// Pen bottom nav: 17px stroke outline icons, 9pt Inter labels,
// active #2878F6 bold / inactive #7D8AA5. Monochrome text glyphs only.
const TABS: { key: TabKey; label: string; glyph: string }[] = [
  { key: "home", label: "Trang chủ", glyph: "⌂" },
  { key: "favorites", label: "Yêu thích", glyph: "♥" },
  { key: "notifications", label: "Thông báo", glyph: "◎" },
  { key: "profile", label: "Cá nhân", glyph: "○" },
];

export function BottomNav({
  active,
  onChange,
}: {
  active: TabKey;
  onChange: (tab: TabKey) => void;
}) {
  const insets = useSafeAreaInsets();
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
      {TABS.map((t) => {
        const on = t.key === active;
        return (
          <TouchableOpacity
            key={t.key}
            onPress={() => onChange(t.key)}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.item}
          >
            <View style={[styles.tabBody, on && styles.tabBodyOn]}>
              <Text style={[styles.glyph, on && styles.glyphOn]}>
                {t.glyph}
              </Text>
              <Text style={[styles.label, on && styles.labelOn]}>{t.label}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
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
  // Khối tab: active nền primary đặc + icon/chữ trắng phát sáng đồng bộ.
  tabBody: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    minWidth: 68,
    minHeight: 52,
  },
  tabBodyOn: {
    backgroundColor: colors.primary,
    // Phát sáng cùng tông xanh.
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },
  glyph: { fontSize: 22, lineHeight: 26, color: colors.muted },
  glyphOn: { color: "#FFFFFF", fontWeight: "700" },
  label: {
    fontSize: 11,
    lineHeight: 14,
    color: colors.muted,
    fontWeight: "500",
  },
  labelOn: {
    color: "#FFFFFF",
    fontWeight: "700",
    // Glow nhẹ cho chữ trên nền xanh.
    textShadowColor: "rgba(255,255,255,0.6)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
});
