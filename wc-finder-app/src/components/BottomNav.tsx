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
    <View style={[styles.bar, { height: 58 + insets.bottom, paddingBottom: insets.bottom }]}>
      {TABS.map((t) => {
        const on = t.key === active;
        return (
          <TouchableOpacity
            key={t.key}
            onPress={() => onChange(t.key)}
            activeOpacity={0.7}
            style={styles.item}
          >
            <Text style={[styles.glyph, on && styles.glyphOn]}>{t.glyph}</Text>
            <Text style={[styles.label, on && styles.labelOn]}>{t.label}</Text>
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
    alignItems: "center",
    justifyContent: "center",
  },
  // Pen: 4 items × 60 wide centered as a group, icon 17 + gap 3 + label 9.
  item: { width: 60, alignItems: "center", justifyContent: "center", gap: 3 },
  glyph: { fontSize: 17, color: colors.muted },
  glyphOn: { color: colors.primary },
  label: { fontSize: 9, color: colors.muted },
  labelOn: { color: colors.primary, fontWeight: "700" },
});
