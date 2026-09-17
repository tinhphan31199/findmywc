import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, fonts, radius, spacing } from "../theme";

export function PillButton({
  title,
  onPress,
  variant = "primary",
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "ghost";
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        styles.base,
        variant === "primary" ? styles.primary : styles.ghost,
      ]}
    >
      <Text
        style={variant === "primary" ? styles.primaryText : styles.ghostText}
      >
        {title}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // Shape rule: Kawaii toy-like — full-pill, 48-52 high (thumb zone),
  // deep-teal fill + soft tinted shadow + white top highlight feel.
  base: {
    borderRadius: radius.pill,
    height: 52,
    paddingHorizontal: spacing.xxl,
    alignItems: "center",
    justifyContent: "center",
    // Trắng viền mỏng tạo cảm giác bóng đồ chơi 3D trên nền teal.
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  primary: { backgroundColor: colors.primaryDark },
  primaryText: {includeFontPadding: false, textAlignVertical: "center",  color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  ghost: {
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: "rgba(25,184,176,0.25)",
    shadowColor: "#087F83",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  ghostText: {includeFontPadding: false, textAlignVertical: "center",  color: colors.primaryDark, fontWeight: "700", fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
});

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={cardStyles.card}>{children}</View>;
}

const cardStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    // Viền aqua 5% + bóng teal mềm — nổi trên canvas mà vẫn clean.
    borderWidth: 1,
    borderColor: "#D9ECEA",
    minWidth: 0,
    flexShrink: 1,
    shadowColor: "#087F83",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
});
