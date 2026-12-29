import { memo, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Chevron, CompassGlyph } from "./icons";
import { colors, fonts, motion } from "../theme";

// CTA chính "Bắt đầu chỉ đường": pill teal gradient (primaryDark → primaryDeep,
// chữ trắng đạt ≥4.8:1), đáy 3D tối hơn 4dp, viền kính + vệt gloss, chip la
// bàn bên trái, mũi tên bên phải và vệt sáng quét ngang định kỳ để hút mắt.
// Vẽ native thay cho art đúc sẵn: chữ Việt sắc nét theo font hệ thống, tự co
// khi font scale lớn và có trạng thái disabled rõ ràng khi ngoại tuyến.
export const StartDirectionsCta = memo(function StartDirectionsCta({
  onPress,
  disabled = false,
  label = "Bắt đầu chỉ đường",
  active = true,
}: {
  onPress: () => void;
  disabled?: boolean;
  label?: string;
  // Màn hình đang hiển thị không: map vẫn mount khi user sang tab khác nên
  // loop vệt sáng phải dừng, nếu không nó chạy vô hạn trong nền.
  active?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const [faceW, setFaceW] = useState(0);

  const sweepOn = active && !disabled && !reducedMotion && faceW > 0;

  useEffect(() => {
    if (!sweepOn) {
      sweep.setValue(0);
      return;
    }
    // Vệt sáng quét qua rồi nghỉ lâu: đủ hút mắt vào CTA mà không nhấp nháy.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1600),
        Animated.timing(sweep, {
          toValue: 1,
          duration: 1150,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sweep, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
        Animated.delay(2400),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      sweep.setValue(0);
    };
  }, [sweepOn, sweep]);

  const press = (to: number) => {
    if (reducedMotion) return;
    scale.stopAnimation();
    Animated.timing(scale, {
      toValue: to,
      duration: to === 1 ? motion.pop : 90,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const sweepX = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [-72, faceW + 24],
  });
  const sweepOpacity = sweep.interpolate({
    inputRange: [0, 0.15, 0.85, 1],
    outputRange: [0, 1, 1, 0],
  });

  return (
    <Animated.View style={[styles.wrap, { transform: [{ scale }] }]}>
      <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.92}
        onPressIn={() => press(0.97)}
        onPressOut={() => press(1)}
        accessibilityRole="button"
        accessibilityState={disabled ? { disabled: true } : undefined}
        accessibilityLabel={disabled ? `${label}, cần kết nối mạng` : label}
        style={[styles.container, disabled && styles.containerOff]}
      >
        <View
          style={[styles.face, disabled && styles.faceOff]}
          onLayout={(e) => {
            const w = Math.round(e.nativeEvent.layout.width);
            if (w !== faceW) setFaceW(w);
          }}
        >
          {!disabled && (
            <Svg
              style={styles.gradient}
              width="100%"
              height="100%"
              pointerEvents="none"
            >
              <Defs>
                <LinearGradient id="startCtaFill" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#1FBFB8" />
                  <Stop offset="0.3" stopColor={colors.primaryDark} />
                  <Stop offset="1" stopColor={colors.primaryDeep} />
                </LinearGradient>
              </Defs>
              <Rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                rx={27}
                ry={27}
                fill="url(#startCtaFill)"
              />
            </Svg>
          )}
          {!disabled && <View pointerEvents="none" style={styles.gloss} />}
          {sweepOn && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.sweep,
                {
                  opacity: sweepOpacity,
                  transform: [{ translateX: sweepX }, { skewX: "-22deg" }],
                },
              ]}
            />
          )}
          <View style={styles.chip}>
            <CompassGlyph
              size={22}
              color={disabled ? colors.muted : colors.primaryDark}
            />
          </View>
          <Text
            style={[styles.label, disabled && styles.labelOff]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {label}
          </Text>
          <View style={[styles.arrow, disabled && styles.arrowOff]}>
            <Chevron
              direction="right"
              size={11}
              color={disabled ? colors.muted : colors.surface}
            />
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch" },
  container: {
    height: 58,
    borderRadius: 29,
    // Màu đáy tối hơn lộ ra 4dp dưới mặt nút -> cảm giác nút 3D bấm xuống được.
    backgroundColor: colors.primaryDeep,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.42,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 6,
  },
  containerOff: {
    backgroundColor: colors.aqua,
    shadowOpacity: 0.1,
    elevation: 1,
  },
  face: {
    height: 54,
    borderRadius: 27,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    // Nền dự phòng khi chưa kịp vẽ Svg gradient.
    backgroundColor: colors.primaryDark,
  },
  faceOff: {
    backgroundColor: colors.line,
    borderColor: "rgba(255,255,255,0.8)",
  },
  gradient: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  gloss: {
    position: "absolute",
    top: 3,
    left: 16,
    right: 16,
    height: 16,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  sweep: {
    position: "absolute",
    top: -10,
    bottom: -10,
    left: 0,
    width: 48,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  chip: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  label: {
    flex: 1,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontFamily: fonts.extraBold,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: 0.2,
    color: colors.surface,
    textShadowColor: "rgba(4,72,76,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  labelOff: {
    color: colors.muted,
    textShadowColor: "transparent",
  },
  arrow: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    // Nền tối trong mờ để mũi tên trắng nổi rõ (trắng trên trắng trong mờ chỉ
    // đạt ~2.6:1; đổi sang nền tối đạt ~5.7:1).
    backgroundColor: "rgba(4,72,76,0.32)",
  },
  arrowOff: { backgroundColor: "rgba(255,255,255,0.7)" },
});
