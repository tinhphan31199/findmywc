import { useEffect, useRef } from "react";
import {
  Animated,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { ArtIcon } from "./ArtIcon";
import type { ArtIconName } from "../assets/iconArtSource";
import { colors, fonts, outline, radius, spacing } from "../theme";

export function PillButton({
  title,
  onPress,
  variant = "primary",
  size = "md",
  style,
  disabled = false,
  accessibilityLabel,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "sm";
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityLabel?: string;
  icon?: ArtIconName;
}) {
  const chipSize = size === "sm" ? 28 : 32;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      disabled={disabled}
      style={[
        styles.base,
        variant === "primary" && styles.primary,
        variant === "secondary" && styles.secondary,
        variant === "ghost" && styles.ghost,
        size === "sm" && styles.sm,
        style,
      ]}
      accessibilityRole="button"
      accessibilityState={disabled ? { disabled: true } : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      {icon ? (
        <View
          style={[
            styles.iconChip,
            { width: chipSize, height: chipSize, borderRadius: chipSize / 2 },
          ]}
        >
          <ArtIcon name={icon} size={chipSize - 8} />
        </View>
      ) : null}
      <Text
        style={[
          variant === "primary" ? styles.primaryText : styles.coloredText,
          size === "sm" && styles.smText,
        ]}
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
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    // Trắng viền mỏng tạo cảm giác bóng đồ chơi 3D trên nền teal.
    borderWidth: 2,
    borderColor: outline.white65,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  primary: { backgroundColor: colors.primaryDark },
  // CTA chữ dùng cỡ body 14 (đúng thang type 12/14/18/22).
  primaryText: {includeFontPadding: false, textAlignVertical: "center",  color: colors.surface, fontWeight: "700", fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  // Secondary: nút trắng viền aqua cho hành động phụ (huỷ, thử lại...).
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  ghost: {
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: outline.aqua25,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  coloredText: {includeFontPadding: false, textAlignVertical: "center",  color: colors.primaryDark, fontWeight: "700", fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  // Size sm: 44pt chuẩn tap-target cho nút phụ trong hàng.
  sm: { height: 44, paddingHorizontal: spacing.lg },
  smText: { fontSize: 14, lineHeight: 20 },
  // Khung tròn trắng sau icon 3D: giữ icon sạch trên nền teal đậm và tạo
  // cảm giác huy hiệu đồ chơi.
  iconChip: {
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
});

export function Card({
  children,
  onPress,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  if (onPress) {
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onPress}
        style={cardStyles.card}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={cardStyles.card}>{children}</View>;
}

// Tim yêu thích: nảy nhẹ mỗi lần bật (không nảy lúc mount list, không
// nảy khi bỏ chọn) — micro-feedback cho thao tác "đổi state".
export function PopHeart({
  active,
  style,
}: {
  active: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const prevActive = useRef(active);

  useEffect(() => {
    const was = prevActive.current;
    prevActive.current = active;
    if (was === active || !active || reducedMotion) return;
    scale.setValue(0.7);
    Animated.spring(scale, {
      toValue: 1,
      speed: 20,
      bounciness: 12,
      useNativeDriver: true,
    }).start();
  }, [active, reducedMotion, scale]);

  return (
    <Animated.Text style={[style, { transform: [{ scale }] }]}>
      {active ? "♥︎" : "♡︎"}
    </Animated.Text>
  );
}

const cardStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    // Viền aqua 5% + bóng teal mềm — nổi trên canvas mà vẫn clean.
    borderWidth: 1,
    borderColor: colors.line,
    minWidth: 0,
    flexShrink: 1,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
});
