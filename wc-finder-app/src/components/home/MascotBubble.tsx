import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { BUBBLE_MASCOT_ANIM } from "../../assets/bubbleMascotSource";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { colors, fonts, spacing } from "../../theme";

const SIZE = 58;
export const MascotBubble = memo(function MascotBubble({
  width, height, insetLeft, insetTop, navClear, total, active, onOpen, bottomOffset = 0,
}: {
  width: number;
  height: number;
  insetLeft: number;
  insetTop: number;
  navClear: number;
  total: number;
  active: boolean;
  onOpen: () => void;
  bottomOffset?: number;
}) {
  const reduced = useReducedMotion();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const imageRef = useRef<Image>(null);
  const playing = active && foreground && !reduced;
  const syncPlayback = useCallback(() => {
    if (playing) void imageRef.current?.startAnimating();
    else void imageRef.current?.stopAnimating();
  }, [playing]);
  useEffect(syncPlayback, [syncPlayback]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const left = spacing.lg + insetLeft;
  const bottom = 130 + navClear + bottomOffset;
  const top = height - bottom - SIZE;
  const minX = 8 - left;
  const maxX = Math.max(minX, width - SIZE - 8 - left);
  const minY = insetTop + 12 - top;
  const maxY = Math.max(minY, height - navClear - SIZE - 12 - top);
  const gesture = useMemo(() => Gesture.Race(
    Gesture.Pan().minDistance(6)
      .onStart(() => { startX.value = x.value; startY.value = y.value; })
      .onUpdate((event) => {
        x.value = Math.min(maxX, Math.max(minX, startX.value + event.translationX));
        y.value = Math.min(maxY, Math.max(minY, startY.value + event.translationY));
      }),
    Gesture.Tap().onEnd((_event, success) => { if (success) runOnJS(onOpen)(); }),
  ), [x, y, startX, startY, minX, maxX, minY, maxY, onOpen]);
  const position = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  const openAccessible = useCallback(() => onOpen(), [onOpen]);
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.bubble, { left, bottom }, position]}
        accessibilityRole="button" accessibilityLabel="Mở danh sách WC gần bạn"
        onAccessibilityTap={openAccessible}>
        <Image ref={imageRef} source={BUBBLE_MASCOT_ANIM.source} style={styles.logo} contentFit="cover"
          autoplay={playing} onLoad={syncPlayback} transition={0} />
        <View style={styles.count}><Text style={styles.countText}>{total}</Text></View>
      </Animated.View>
    </GestureDetector>
  );
});
const styles = StyleSheet.create({
  bubble: { position: "absolute", width: SIZE, height: SIZE, borderRadius: 29,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
    alignItems: "center", justifyContent: "center", shadowColor: colors.primaryDark,
    shadowOpacity: 0.14, shadowRadius: 4, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  logo: { width: 42, height: 42, borderRadius: 21 },
  count: { position: "absolute", top: -5, right: -7, minWidth: 20, height: 20,
    borderRadius: 10, paddingHorizontal: 5, backgroundColor: colors.primaryDark,
    alignItems: "center", justifyContent: "center" },
  countText: { includeFontPadding: false, fontSize: 11, lineHeight: 14,
    fontWeight: "800", fontFamily: fonts.bold, color: colors.surface },
});
