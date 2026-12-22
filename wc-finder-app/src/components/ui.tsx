import { useEffect, useRef } from "react";
import {
  Animated,
  StyleProp,
  StyleSheet,
  TextStyle,
  TouchableOpacity,
  View,
} from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { colors, radius, spacing } from "../theme";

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
