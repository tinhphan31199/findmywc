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
  // Shape rule: buttons are full-pill, one line labels.
  base: {
    borderRadius: 999,
    height: 42,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: colors.accentDark },
  primaryText: {includeFontPadding: false, textAlignVertical: "center",  color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 13 },
  ghost: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: colors.line,
  },
  ghostText: {includeFontPadding: false, textAlignVertical: "center",  color: colors.ink, fontWeight: "600", fontFamily: fonts.semiBold, fontSize: 16 },
});

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={cardStyles.card}>{children}</View>;
}

const cardStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    minWidth: 0,
    flexShrink: 1,
  },
});
