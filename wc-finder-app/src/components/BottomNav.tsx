import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "../theme";

export type TabKey = "home" | "favorites" | "notifications" | "profile";

const TABS: { key: TabKey; label: string; glyph: string }[] = [
  { key: "home", label: "Trang chủ", glyph: "⌂" },
  { key: "favorites", label: "Yêu thích", glyph: "♥" },
  { key: "notifications", label: "Thông báo", glyph: "🔔" },
  { key: "profile", label: "Cá nhân", glyph: "👤" },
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
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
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
    paddingTop: 8,
  },
  item: { flex: 1, alignItems: "center", gap: 2 },
  glyph: { fontSize: 20, color: colors.muted },
  glyphOn: { color: colors.primary },
  label: { fontSize: 9, color: colors.muted },
  labelOn: { color: colors.primary, fontWeight: "700" },
});
