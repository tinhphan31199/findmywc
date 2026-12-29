import { memo, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { colors, fonts } from "../../theme";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { formatOverviewCount } from "../../utils/cityOverview";
import { AppIcon, PodLens } from "./CityOverviewArt";

export interface CityPulsePodProps {
  total: number | null | undefined;
  nearbyLabel: string;
  favoritesCount: number | null;
  online: boolean;
  active: boolean;
  onPress: () => void;
  insetLeft: number;
  insetRight: number;
  navClear: number;
}

export const CityPulsePod = memo(function CityPulsePod({
  total,
  nearbyLabel,
  favoritesCount,
  online,
  active,
  onPress,
  insetLeft,
  insetRight,
  navClear,
}: CityPulsePodProps) {
  const reducedMotion = useReducedMotion();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const halo = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => sub.remove();
  }, []);

  const play = active && appActive && online && !reducedMotion;
  useEffect(() => {
    if (!play) {
      halo.stopAnimation();
      halo.setValue(0);
      return;
    }
    halo.setValue(0);
    const loop = Animated.loop(
      Animated.timing(halo, {
        toValue: 1,
        duration: 1600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [play, halo]);

  const totalLabel = formatOverviewCount(total);
  const favoriteLabel =
    favoritesCount == null ? "—" : formatOverviewCount(favoritesCount);
  const a11yLabel = `Tổng ${
    totalLabel === "—" ? "đang cập nhật" : `${totalLabel} WC`
  }. ${nearbyLabel}. ${
    favoritesCount == null
      ? "Đang tải mục đã lưu"
      : `${formatOverviewCount(favoritesCount)} đã lưu`
  }. Mở tổng quan thành phố.`;

  const haloScale = halo.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.9],
  });
  const haloOpacity = halo.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0],
  });
  const dotColor = online ? colors.ok : colors.unknown;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.host,
        {
          left: 12 + insetLeft,
          right: 12 + insetRight,
          bottom: navClear + 8,
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        style={styles.pod}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityHint="Mở bảng tổng quan thành phố"
        testID="city-pulse-pod"
      >
        <View pointerEvents="none" style={styles.skin}>
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 360 66"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient id="fcp-pod-bg" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" />
                <Stop offset="1" stopColor="#F8FFFE" />
              </LinearGradient>
            </Defs>
            <Rect width="360" height="66" rx="24" fill="url(#fcp-pod-bg)" />
            <Rect
              x="0.5"
              y="0.5"
              width="359"
              height="65"
              rx="23.5"
              fill="none"
              stroke={colors.line}
              strokeWidth="1"
            />
          </Svg>
        </View>

        <View style={styles.lensWrap}>
          <View style={styles.lensClip}>
            <PodLens />
          </View>
          <View pointerEvents="none" style={styles.lensRing} />
        </View>

        <View style={styles.copy}>
          <View style={styles.totalRow}>
            <Text
              style={styles.num}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {totalLabel}
            </Text>
            <Text style={styles.unit}>WC</Text>
          </View>
          <View style={styles.nearRow}>
            <View style={styles.liveDot}>
              {play ? (
                <Animated.View
                  style={[
                    styles.liveHalo,
                    {
                      backgroundColor: dotColor,
                      opacity: haloOpacity,
                      transform: [{ scale: haloScale }],
                    },
                  ]}
                />
              ) : null}
              <View style={[styles.liveCore, { backgroundColor: dotColor }]} />
            </View>
            <Text style={styles.nearText} numberOfLines={1}>
              {nearbyLabel}
            </Text>
          </View>
        </View>

        <View style={styles.fav}>
          <View style={styles.favTop}>
            <AppIcon name="heart" size={12} color={colors.blushDeep} />
            <Text
              style={styles.favCount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {favoriteLabel}
            </Text>
          </View>
          <Text style={styles.favLabel} numberOfLines={1}>
            đã lưu
          </Text>
        </View>

        <View pointerEvents="none" style={styles.openBadge}>
          <AppIcon
            name="arrow-up-right"
            size={12}
            color={colors.surface}
            strokeWidth={2.6}
          />
        </View>
      </TouchableOpacity>
    </View>
  );
});

const styles = StyleSheet.create({
  host: {
    position: "absolute",
  },
  pod: {
    height: 66,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 24,
    backgroundColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  skin: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 24,
    overflow: "hidden",
  },
  lensWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#D8F5F2",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  lensClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 23,
    overflow: "hidden",
  },
  lensRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  totalRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  num: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    lineHeight: 22,
    letterSpacing: -0.7,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  unit: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.27,
    color: colors.body,
    includeFontPadding: false,
  },
  nearRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 5,
  },
  liveDot: {
    width: 12,
    height: 12,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  liveHalo: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  liveCore: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  nearText: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: -0.11,
    color: colors.primaryDeep,
  },
  fav: {
    width: 48,
    flexBasis: 48,
    flexGrow: 0,
    flexShrink: 0,
    paddingLeft: 7,
    alignItems: "center",
    borderLeftWidth: 1,
    borderStyle: "dashed",
    borderLeftColor: "#C9E7E3",
  },
  favTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  favCount: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    lineHeight: 18,
    letterSpacing: -0.32,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  favLabel: {
    marginTop: 3,
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: -0.22,
    color: colors.body,
    textAlign: "center",
  },
  openBadge: {
    position: "absolute",
    top: -9,
    right: 12,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primaryDeep,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.28,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
});
