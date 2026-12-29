import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Animated,
  Easing,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import ReanimatedAnimated, {
  Easing as ReanimatedEasing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { HOME_ART } from "../../assets/homeArtSource";
import { colors, fonts, spacing } from "../../theme";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import {
  buildActivityTrail,
  buildJourney,
  computeStreak,
  formatOverviewCount,
  formatRadius,
  offlineMeter,
  type JourneyStatsLike,
  type TrailHistoryEntry,
  type TrailStop,
} from "../../utils/cityOverview";
import {
  AppIcon,
  CityDiorama,
  PostcardArt,
  type PostcardVariant,
} from "./CityOverviewArt";

export interface OverviewStatsModule {
  total: number | null;
  loading: boolean;
  error: boolean;
  updatedAt: number | null;
  onRetry: () => void;
}

export interface OverviewNearbyModule {
  count: number | null;
  loading: boolean;
  error: boolean;
  offline: boolean;
  radiusMeters: number;
  updatedAt: number | null;
}

export interface OverviewFavoritesModule {
  names: string[];
  count: number;
  loaded: boolean;
}

export interface OverviewHistoryModule {
  items: TrailHistoryEntry[];
  loaded: boolean;
}

export interface OverviewJourneyModule {
  signedIn: boolean;
  loading: boolean;
  error: boolean;
  gamification: JourneyStatsLike | null | undefined;
  contributions: number | null;
  onRetry: () => void;
}

export interface OverviewOfflineModule {
  savedCount: number;
  hydrated: boolean;
  downloading: boolean;
  downloadProgress: { loaded: number; total: number } | null;
  lastDownloadCount: number | null;
}

export interface CityOverviewViewProps {
  active: boolean;
  onOpenNearby: () => void;
  onOpenFavorites: () => void;
  onOpenOffline: () => void;
  onOpenHistory: () => void;
  onSignIn: () => void;
  stats: OverviewStatsModule;
  nearby: OverviewNearbyModule;
  favorites: OverviewFavoritesModule;
  history: OverviewHistoryModule;
  journey: OverviewJourneyModule;
  offline: OverviewOfflineModule;
  locationLabel: string;
  online: boolean;
  width: number;
  topInset: number;
  insetLeft: number;
  insetRight: number;
  navClear: number;
}

function SkeletonPulse({
  children,
  style,
  label,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  label?: string;
}) {
  const reducedMotion = useReducedMotion();
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    if (reducedMotion) {
      pulse.stopAnimation();
      pulse.setValue(0.85);
      return;
    }
    pulse.setValue(0.55);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.95,
          duration: 850,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 850,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, pulse]);

  return (
    <Animated.View
      style={[style, { opacity: pulse }]}
      accessible={Boolean(label)}
      accessibilityLabel={label}
    >
      {children}
    </Animated.View>
  );
}

function SkeletonBar({
  width,
  height,
  radius = 8,
  color = "rgba(8,127,131,0.12)",
  style,
}: {
  width: DimensionValue;
  height: number;
  radius?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[{ width, height, borderRadius: radius, backgroundColor: color }, style]}
    />
  );
}

function GradientBackdrop({
  id,
  from,
  to,
  mid,
  children,
}: {
  id: string;
  from: string;
  to: string;
  mid?: string;
  children?: ReactNode;
}) {
  return (
    <View pointerEvents="none" style={styles.cardClip}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={from} />
            <Stop offset="48%" stopColor={mid ?? from} />
            <Stop offset="100%" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
      </Svg>
      {children}
    </View>
  );
}

// Số tổng WC: đếm tăng dần + bật nảy + quầng sáng kèm tia lấp lánh khi dữ
// liệu về hoặc thay đổi; chữ hiển thị nằm trong khung chừa sẵn theo giá trị
// cuối để "WC" bên cạnh không giật ngang trong lúc đếm. Tách riêng component
// để mỗi frame đếm chỉ re-render phần con số, tôn trọng giảm chuyển động.
function HeroCount({
  value,
  active,
  narrow,
  reducedMotion,
}: {
  value: number | null;
  active: boolean;
  narrow: boolean;
  reducedMotion: boolean;
}) {
  const valid =
    typeof value === "number" && Number.isFinite(value) && value >= 0;
  const target = valid ? Math.round(value as number) : null;
  const animateOnMount =
    active && !reducedMotion && target != null && target > 0;

  const [ghostW, setGhostW] = useState(0);
  const [shown, setShown] = useState(() =>
    formatOverviewCount(animateOnMount ? 0 : target),
  );
  const shownRef = useRef(shown);
  const displayedRef = useRef<number | null>(animateOnMount ? 0 : target);
  const countValue = useRef(new Animated.Value(target ?? 0)).current;
  const pop = useRef(new Animated.Value(animateOnMount ? 0 : 1)).current;
  const ping = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const id = countValue.addListener(({ value: current }) => {
      const rounded = Math.max(0, Math.round(current));
      displayedRef.current = rounded;
      const text = formatOverviewCount(rounded);
      if (shownRef.current === text) return;
      shownRef.current = text;
      setShown(text);
    });
    return () => countValue.removeListener(id);
  }, [countValue]);

  useEffect(() => {
    const snap = (next: number | null) => {
      countValue.stopAnimation();
      displayedRef.current = next;
      pop.setValue(1);
      ping.setValue(0);
      const text = formatOverviewCount(next);
      if (shownRef.current !== text) {
        shownRef.current = text;
        setShown(text);
      }
    };
    if (target == null || !active || reducedMotion) {
      snap(target);
      return;
    }
    const from = displayedRef.current ?? 0;
    if (from === target) {
      const text = formatOverviewCount(target);
      if (shownRef.current !== text) {
        shownRef.current = text;
        setShown(text);
      }
      return;
    }
    countValue.stopAnimation();
    countValue.setValue(from);
    pop.stopAnimation();
    pop.setValue(0);
    const bounce = Animated.spring(pop, {
      toValue: 1,
      speed: 18,
      bounciness: 13,
      useNativeDriver: true,
    });
    bounce.start();
    ping.stopAnimation();
    ping.setValue(0);
    const burst = Animated.sequence([
      Animated.delay(80),
      Animated.timing(ping, {
        toValue: 1,
        duration: 620,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    burst.start();
    const run = Animated.timing(countValue, {
      toValue: target,
      duration: from === 0 ? 900 : 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    run.start(({ finished }) => {
      if (!finished) return;
      displayedRef.current = target;
      const text = formatOverviewCount(target);
      if (shownRef.current !== text) {
        shownRef.current = text;
        setShown(text);
      }
    });
    return () => {
      run.stop();
      bounce.stop();
      burst.stop();
    };
  }, [active, countValue, ping, pop, reducedMotion, target]);

  const popScale = pop.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 1],
  });
  const popLift = pop.interpolate({
    inputRange: [0, 1],
    outputRange: [8, 0],
  });
  const popOpacity = pop.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0, 1, 1],
    extrapolate: "clamp",
  });
  const pingOpacity = ping.interpolate({
    inputRange: [0, 0.18, 1],
    outputRange: [0, 1, 0],
  });
  const pingScale = ping.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 1.35],
  });
  const sparkOpacity = ping.interpolate({
    inputRange: [0, 0.15, 0.6, 1],
    outputRange: [0, 1, 1, 0],
  });
  const sparkScale = ping.interpolate({
    inputRange: [0, 0.3, 0.6, 1],
    outputRange: [0.3, 1.2, 1, 0.7],
  });
  const sparkLift = ping.interpolate({
    inputRange: [0, 1],
    outputRange: [7, -7],
  });

  return (
    <>
      {ghostW > 0 && target != null ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.heroCountPing,
            {
              width: ghostW + 28,
              opacity: pingOpacity,
              transform: [{ scale: pingScale }],
            },
          ]}
        />
      ) : null}
      <Text
        style={[
          styles.heroNum,
          narrow && styles.heroNumNarrow,
          styles.heroCountGhost,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && w !== ghostW) setGhostW(w);
        }}
      >
        {formatOverviewCount(target)}
      </Text>
      <Animated.Text
        style={[
          styles.heroNum,
          narrow && styles.heroNumNarrow,
          styles.heroCountLive,
          ghostW > 0 && { width: ghostW },
          {
            opacity: popOpacity,
            transform: [{ translateY: popLift }, { scale: popScale }],
          },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
        accessibilityLabel={formatOverviewCount(target)}
      >
        {shown}
      </Animated.Text>
      {ghostW > 0 && target != null ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.heroCountSpark,
            {
              left: ghostW - 9,
              opacity: sparkOpacity,
              transform: [{ translateY: sparkLift }, { scale: sparkScale }],
            },
          ]}
        >
          <AppIcon name="sparkle" size={14} color={colors.star} />
        </Animated.View>
      ) : null}
    </>
  );
}

type FanPlacement = "back" | "mid" | "front";

// Toạ độ + góc xoay của 3 vị trí trong quạt thẻ; tách số để animation nội suy
// mượt back → mid → front khi vuốt thẻ trên cùng ra phải.
function fanPose(placement: FanPlacement, narrow: boolean) {
  "worklet";
  if (placement === "back") return { x: 0, y: 8, rotate: -12 };
  if (placement === "mid") return { x: narrow ? 16 : 20, y: -2, rotate: 5 };
  return { x: narrow ? 24 : 29, y: 6, rotate: -3.5 };
}

function fanTransform(
  placement: FanPlacement,
  narrow: boolean,
): NonNullable<ViewStyle["transform"]> {
  const pose = fanPose(placement, narrow);
  return [
    { translateX: pose.x },
    { translateY: pose.y },
    { rotate: `${pose.rotate}deg` },
  ];
}

interface FanCardSpec {
  key: string;
  variant: PostcardVariant;
  nameIndex: number;
}

const FAN_SIZE = 3;
// Thứ tự gốc của chồng thẻ: park (trên cùng) → cafe → bến Thành (dưới cùng).
const FAN_DECK: FanCardSpec[] = [
  { key: "park", variant: "park", nameIndex: 0 },
  { key: "cafe", variant: "cafe", nameIndex: 1 },
  { key: "ben-thanh", variant: "ben-thanh", nameIndex: 2 },
];
// Thứ tự vẽ từ dưới lên trên cho quạt skeleton lúc chưa tải xong.
const FAN_SKELETON_SLOTS: FanPlacement[] = ["back", "mid", "front"];

// Quãng kéo để chốt lật thẻ, quãng bay hẳn ra khỏi quạt và mốc bắt đầu mờ dần.
const FAN_COMMIT_X = 44;
const FAN_OUT_X = 150;
const FAN_FADE_FROM = 38;
const FAN_DRAG_TILT = 0.12;
const FAN_GHOST_OPACITY = 0.68;

function FanCard({
  index,
  variant,
  name,
  count,
  top,
  narrow,
  dragX,
  topSV,
  enter,
  wobble,
  reducedMotion,
}: {
  index: number;
  variant: PostcardVariant;
  name: string | undefined;
  count: number;
  top: number;
  narrow: boolean;
  dragX: SharedValue<number>;
  topSV: SharedValue<number>;
  enter: SharedValue<number>;
  wobble: SharedValue<number>;
  reducedMotion: boolean;
}) {
  const slot = (index - top + FAN_SIZE) % FAN_SIZE;
  const isFront = slot === 0;
  const isEmptyFront = isFront && !name && count === 0;
  const ghost = !name && !isEmptyFront;
  const caption = name
    ? name
    : isFront
      ? count > 0
        ? "Đã lưu"
        : "Sổ tay trống"
      : null;

  const cardStyle = useAnimatedStyle(() => {
    const role = ((index - topSV.value) % FAN_SIZE + FAN_SIZE) % FAN_SIZE;
    const front = fanPose("front", narrow);
    const mid = fanPose("mid", narrow);
    const back = fanPose("back", narrow);
    const dim = ghost ? FAN_GHOST_OPACITY : 1;
    const raw = dragX.value;
    const p = Math.min(1, Math.max(0, raw / FAN_COMMIT_X));
    // Rung lệch pha giữa các thẻ; dịu về tư thế tĩnh khi kéo thẻ hoặc giảm chuyển động.
    const calm = 1 - Math.min(1, Math.abs(raw) / 14);
    const w = (reducedMotion ? 0 : wobble.value) * calm;
    const phase = index * 2.1;
    const angle = w * Math.PI * 2;
    const wave = (Math.cos(phase) - Math.cos(angle + phase)) / 2;
    const lift = (Math.cos(phase + 1.3) - Math.cos(angle + phase + 1.3)) / 2;
    if (role === 0) {
      const fade =
        raw <= FAN_FADE_FROM
          ? 1
          : 1 - Math.min(1, (raw - FAN_FADE_FROM) / (FAN_OUT_X - FAN_FADE_FROM));
      return {
        opacity: dim * fade,
        transform: [
          { translateX: front.x + raw + wave * 1.6 },
          { translateY: front.y - p * 1.5 + lift * 2 },
          { rotate: `${front.rotate + raw * FAN_DRAG_TILT + wave * 3.8}deg` },
          { scale: 1 + p * 0.035 + wave * 0.014 },
        ],
      };
    }
    const q = p * p * (3 - 2 * p);
    if (role === 1) {
      return {
        opacity: dim,
        transform: [
          { translateX: mid.x + (front.x - mid.x) * q + wave * 1.3 },
          { translateY: mid.y + (front.y - mid.y) * q + lift * 1.6 },
          {
            rotate: `${mid.rotate + (front.rotate - mid.rotate) * q + wave * 2.8}deg`,
          },
        ],
      };
    }
    const e = enter.value;
    return {
      opacity: dim * e,
      transform: [
        {
          translateX:
            back.x + (mid.x - back.x) * q + (1 - e) * 14 + wave * 1.1,
        },
        { translateY: back.y + (mid.y - back.y) * q + lift * 1.4 },
        {
          rotate: `${back.rotate + (mid.rotate - back.rotate) * q + wave * 3.2}deg`,
        },
      ],
    };
  }, [ghost, index, narrow, reducedMotion, wobble]);

  const stampStyle = useAnimatedStyle(() => {
    const role = ((index - topSV.value) % FAN_SIZE + FAN_SIZE) % FAN_SIZE;
    return { opacity: role === 0 && !ghost ? 1 : 0 };
  }, [ghost, index]);

  return (
    <ReanimatedAnimated.View
      style={[
        styles.postcard,
        narrow && styles.postcardNarrow,
        isFront && styles.postcardFront,
        ghost && styles.postcardGhost,
        { zIndex: FAN_SIZE - slot },
        cardStyle,
      ]}
    >
      <View
        style={[
          styles.postcardArt,
          ghost && styles.postcardArtGhost,
          isEmptyFront && styles.postcardEmptyArt,
        ]}
      >
        {isEmptyFront ? (
          <AppIcon name="heart" size={26} color={colors.blushDeep} />
        ) : !ghost ? (
          <PostcardArt variant={variant} />
        ) : null}
      </View>
      <ReanimatedAnimated.View
        pointerEvents="none"
        style={[styles.stampWrap, stampStyle]}
      >
        <View style={styles.stamp}>
          <AppIcon name="heart" size={11} color={colors.surface} />
        </View>
      </ReanimatedAnimated.View>
      {caption ? (
        <View style={styles.postcapWrap}>
          <Text style={styles.postcap} numberOfLines={2}>
            {caption}
          </Text>
        </View>
      ) : null}
    </ReanimatedAnimated.View>
  );
}

function PostcardFan({
  names,
  count,
  narrow,
  reducedMotion,
  active,
}: {
  names: string[];
  count: number;
  narrow: boolean;
  reducedMotion: boolean;
  active: boolean;
}) {
  const [top, setTop] = useState(0);
  const dragX = useSharedValue(0);
  const topSV = useSharedValue(0);
  const enter = useSharedValue(1);
  const startX = useSharedValue(0);
  const busy = useSharedValue(0);
  const synced = useSharedValue(1);
  const wobble = useSharedValue(0);

  useEffect(() => {
    if (!active || reducedMotion) {
      cancelAnimation(wobble);
      wobble.value = 0;
      return;
    }
    wobble.value = 0;
    wobble.value = withRepeat(
      withTiming(1, { duration: 1400, easing: ReanimatedEasing.linear }),
      -1,
      false,
    );
    return () => {
      cancelAnimation(wobble);
      wobble.value = 0;
    };
  }, [active, reducedMotion, wobble]);

  const advanceTop = useCallback(() => {
    setTop((prev) => (prev + 1) % FAN_SIZE);
  }, []);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(count > 0)
        .activeOffsetX([-12, 12])
        .failOffsetY([-12, 12])
        .onBegin(() => {
          if (busy.value === 1) {
            synced.value = 0;
            return;
          }
          cancelAnimation(dragX);
          startX.value = dragX.value;
          synced.value = 1;
        })
        .onUpdate((event) => {
          if (busy.value === 1) {
            synced.value = 0;
            return;
          }
          // Chạm mới ngay lúc thẻ cũ đang bay ra: neo lại mốc kéo theo ngón
          // tay để thẻ không nhảy khi animation chuyển thẻ kết thúc.
          if (synced.value === 0) {
            startX.value = dragX.value - event.translationX;
            synced.value = 1;
          }
          const raw = startX.value + event.translationX;
          dragX.value =
            raw >= 0
              ? Math.min(FAN_OUT_X + 18, raw)
              : Math.max(-14, raw * 0.32);
        })
        .onEnd((event) => {
          if (busy.value === 1) return;
          const shouldSwipe =
            dragX.value >= FAN_COMMIT_X ||
            (event.velocityX > 650 && dragX.value > 8);
          if (!shouldSwipe) {
            dragX.value = reducedMotion
              ? 0
              : withSpring(0, { damping: 16, stiffness: 210, mass: 0.6 });
            return;
          }
          if (reducedMotion) {
            dragX.value = 0;
            topSV.value = (topSV.value + 1) % FAN_SIZE;
            enter.value = 1;
            runOnJS(advanceTop)();
            return;
          }
          busy.value = 1;
          dragX.value = withTiming(
            FAN_OUT_X,
            {
              duration: 200,
              easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
            },
            (finished) => {
              "worklet";
              if (!finished) return;
              topSV.value = (topSV.value + 1) % FAN_SIZE;
              dragX.value = 0;
              enter.value = 0;
              enter.value = withTiming(1, {
                duration: 260,
                easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
              });
              busy.value = 0;
              runOnJS(advanceTop)();
            },
          );
        })
        .onFinalize((_event, success) => {
          if (success || busy.value === 1) return;
          dragX.value = reducedMotion
            ? 0
            : withSpring(0, { damping: 16, stiffness: 210, mass: 0.6 });
        }),
    [advanceTop, busy, count, dragX, enter, reducedMotion, startX, synced, topSV],
  );

  // Trình đọc màn hình không vuốt ngang được nên chạm đúp sẽ lật thẻ thay thế.
  const advanceFromA11y = useCallback(() => {
    if (count <= 0 || busy.value === 1) return;
    if (reducedMotion) {
      dragX.value = 0;
      topSV.value = (topSV.value + 1) % FAN_SIZE;
      enter.value = 1;
      setTop((prev) => (prev + 1) % FAN_SIZE);
      return;
    }
    busy.value = 1;
    dragX.value = withTiming(
      FAN_OUT_X,
      { duration: 200, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) },
      (finished) => {
        "worklet";
        if (!finished) return;
        topSV.value = (topSV.value + 1) % FAN_SIZE;
        dragX.value = 0;
        enter.value = 0;
        enter.value = withTiming(1, {
          duration: 260,
          easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
        });
        busy.value = 0;
        runOnJS(advanceTop)();
      },
    );
  }, [advanceTop, busy, count, dragX, enter, reducedMotion, topSV]);

  const frontName = names[top];
  const fanLabel =
    count > 0
      ? frontName
        ? `Thẻ địa điểm ${frontName}. Vuốt sang phải để xem thẻ tiếp theo`
        : "Thẻ địa điểm đã lưu. Vuốt sang phải để xem thẻ tiếp theo"
      : "Sổ tay trống";

  return (
    <GestureDetector gesture={pan}>
      <ReanimatedAnimated.View
        style={[styles.fan, narrow && styles.fanNarrow]}
        accessible
        accessibilityRole={count > 0 ? "button" : undefined}
        accessibilityLabel={fanLabel}
        accessibilityActions={
          count > 0 ? [{ name: "activate", label: "Xem thẻ tiếp theo" }] : undefined
        }
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "activate") advanceFromA11y();
        }}
        onAccessibilityTap={advanceFromA11y}
      >
        {FAN_DECK.map((card, index) => (
          <FanCard
            key={card.key}
            index={index}
            variant={card.variant}
            name={names[card.nameIndex]}
            count={count}
            top={top}
            narrow={narrow}
            dragX={dragX}
            topSV={topSV}
            enter={enter}
            wobble={wobble}
            reducedMotion={reducedMotion}
          />
        ))}
      </ReanimatedAnimated.View>
    </GestureDetector>
  );
}

function JourneyRing({ progress }: { progress: number }) {
  const dash = Math.max(0.001, Math.min(1, progress)) * 113.1;
  return (
    <View style={styles.ringWrap}>
      <Svg width={42} height={42} viewBox="0 0 46 46">
        <Circle
          cx="23"
          cy="23"
          r="18"
          fill="none"
          stroke={colors.lilac}
          strokeWidth="5"
        />
        <Circle
          cx="23"
          cy="23"
          r="18"
          fill="none"
          stroke={colors.primaryDark}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${dash} 113.1`}
          transform="rotate(-90 23 23)"
        />
        <Circle cx="23" cy="23" r="11" fill={colors.sunny} />
      </Svg>
      <View pointerEvents="none" style={styles.ringStar}>
        <AppIcon name="star" size={12} color={colors.amber} />
      </View>
    </View>
  );
}

const TONE_STYLES: Record<TrailStop["tone"], { bg: string; color: string }> = {
  pink: { bg: "#FFE3EC", color: "#E9537F" },
  mint: { bg: colors.mintBg, color: colors.okDark },
  sunny: { bg: colors.sunny, color: colors.amber },
};

export function CityOverviewView({
  active,
  onOpenNearby,
  onOpenFavorites,
  onOpenOffline,
  onOpenHistory,
  onSignIn,
  stats,
  nearby,
  favorites,
  history,
  journey,
  offline,
  locationLabel,
  online,
  width,
  topInset,
  insetLeft,
  insetRight,
  navClear,
}: CityOverviewViewProps) {
  const reducedMotion = useReducedMotion();
  const narrow = width <= 360;
  const ctaScale = useRef(new Animated.Value(1)).current;
  const ctaBob = useRef(new Animated.Value(0)).current;
  const ctaGlow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) ctaScale.setValue(1);
  }, [active, ctaScale]);

  const ctaBobOn = active && !reducedMotion;
  useEffect(() => {
    if (!ctaBobOn) {
      ctaBob.setValue(0);
      ctaGlow.setValue(0);
      return;
    }
    // Nhấp nhô 2 nhịp dứt khoát + vòng sáng thở nhẹ để icon Flushy nổi bật, mời gọi bấm.
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ctaBob, {
          toValue: 1,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(ctaBob, {
          toValue: 0,
          duration: 360,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ctaBob, {
          toValue: 0.42,
          duration: 170,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ctaBob, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(900),
      ]),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ctaGlow, {
          toValue: 1,
          duration: 1000,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ctaGlow, {
          toValue: 0,
          duration: 1200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(400),
      ]),
    );
    bobLoop.start();
    glowLoop.start();
    return () => {
      bobLoop.stop();
      glowLoop.stop();
      ctaBob.setValue(0);
      ctaGlow.setValue(0);
    };
  }, [ctaBobOn, ctaBob, ctaGlow]);

  const ctaHop = ctaBob.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -6],
  });
  const ctaBobScale = ctaBob.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  const mascotLift = ctaBob.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -2],
  });
  const mascotTilt = ctaBob.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "-6deg"],
  });
  const mascotPop = ctaBob.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.05],
  });
  const badgePop = ctaBob.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.16],
  });
  const haloScale = ctaGlow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.26],
  });
  const haloOpacity = ctaGlow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.12, 0.6],
  });

  const animateCta = (toValue: number, duration: number) => {
    if (reducedMotion) {
      ctaScale.setValue(1);
      return;
    }
    ctaScale.stopAnimation();
    Animated.timing(ctaScale, {
      toValue,
      duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const streak = useMemo(() => computeStreak(history.items), [history.items]);
  const journeyModel = useMemo(
    () => buildJourney(journey.gamification, streak),
    [journey.gamification, streak],
  );
  const trail = useMemo(() => buildActivityTrail(history.items), [history.items]);
  const meter = useMemo(
    () =>
      offlineMeter({
        savedCount: offline.savedCount,
        downloading: offline.downloading,
        downloadProgress: offline.downloadProgress,
        lastDownloadCount: offline.lastDownloadCount,
      }),
    [
      offline.savedCount,
      offline.downloading,
      offline.downloadProgress,
      offline.lastDownloadCount,
    ],
  );
  const citySticker = locationLabel.trim() || "TP.HCM";
  const radiusChip = formatRadius(nearby.radiusMeters);
  const radiusChipLabel = radiusChip
    ? `${radiusChip.toUpperCase()} QUANH BẠN`
    : "QUANH BẠN";
  const showOfflineNote = !online || nearby.offline;
  const offlineNoteText = !online
    ? "Đang ngoại tuyến · đang hiển thị dữ liệu đã lưu"
    : "Máy chủ chưa phản hồi · đang hiển thị dữ liệu đã lưu";

  const xpValue = journeyModel.xpLabel.endsWith(" XP")
    ? journeyModel.xpLabel.slice(0, -3)
    : journeyModel.xpLabel;
  const heroCanRetry = stats.error;
  const nearbyReady = nearby.count != null;
  const nearbyCtaLabel = nearbyReady
    ? `Xem ${formatOverviewCount(nearby.count)} WC quanh đây`
    : "Xem danh sách WC quanh đây";
  const favoritesLoaded = favorites.loaded;
  const favoritesEmpty = favoritesLoaded && favorites.count === 0;
  const contributions =
    journey.signedIn && journey.contributions != null
      ? formatOverviewCount(journey.contributions)
      : "—";
  const starCount =
    journey.signedIn && !journey.loading && !journey.error
      ? Math.min(3, Math.max(1, journeyModel.levelNumber))
      : 0;
  const offlineLabel = offline.downloading
    ? "Đang lưu offline"
    : offline.savedCount > 0
      ? "WC offline"
      : "Chưa lưu offline";

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          narrow && styles.contentNarrow,
          {
            paddingTop: topInset + spacing.sm + 1,
            paddingLeft: (narrow ? 12 : 14) + insetLeft,
            paddingRight: (narrow ? 12 : 14) + insetRight,
            paddingBottom: spacing.xl + navClear,
          },
        ]}
      >
        {showOfflineNote ? (
          <View style={styles.offlineNote}>
            <AppIcon name="cloud-down" size={14} color={colors.skyDark} />
            <Text style={styles.offlineNoteText}>{offlineNoteText}</Text>
          </View>
        ) : null}

        <View style={styles.hero}>
          <View pointerEvents="none" style={styles.heroClip}>
            <CityDiorama animate={active && !reducedMotion} />
          </View>
          <View style={styles.heroChip}>
            <View style={styles.heroChipDot} />
            <Text style={styles.heroChipText} numberOfLines={1}>
              {radiusChipLabel}
            </Text>
          </View>
          <View style={styles.heroSticker}>
            <Text style={styles.heroStickerText} numberOfLines={1}>
              {citySticker}
            </Text>
          </View>
          <View style={styles.heroPanel}>
            <View style={styles.heroStat}>
              {stats.loading ? (
                <SkeletonPulse style={styles.heroSkeletonWrap} label="Đang tải tổng WC">
                  <SkeletonBar
                    width={86}
                    height={30}
                    radius={9}
                    color="rgba(8,127,131,0.12)"
                  />
                </SkeletonPulse>
              ) : (
                <View style={styles.heroNumRow}>
                  <HeroCount
                    value={stats.total}
                    active={active}
                    narrow={narrow}
                    reducedMotion={reducedMotion}
                  />
                  <Text style={styles.heroUnit}>WC</Text>
                  {heroCanRetry ? (
                    <TouchableOpacity
                      onPress={stats.onRetry}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Thử lại tải tổng WC"
                    >
                      <Text style={styles.heroRetry}>Thử lại</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}
            </View>
            <Animated.View
              style={{
                transform: [{ translateY: ctaHop }, { scale: ctaBobScale }],
              }}
            >
              <Animated.View style={{ transform: [{ scale: ctaScale }] }}>
              <TouchableOpacity
                style={styles.heroCta}
                onPress={onOpenNearby}
                onPressIn={() => animateCta(0.94, 90)}
                onPressOut={() => animateCta(1, 160)}
                activeOpacity={0.9}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={nearbyCtaLabel}
                testID="city-overview-nearby-cta"
              >
                <View style={styles.heroCtaTileWrap}>
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.heroCtaHalo,
                      { opacity: haloOpacity, transform: [{ scale: haloScale }] },
                    ]}
                  />
                <View style={styles.heroCtaTile}>
                  <View style={styles.heroCtaFace}>
                    <Svg
                      style={styles.heroCtaFill}
                      width="100%"
                      height="100%"
                      pointerEvents="none"
                    >
                      <Defs>
                        <LinearGradient id="homeNearbyFill" x1="0" y1="0" x2="0" y2="1">
                          <Stop offset="0" stopColor="#14B4B0" />
                          <Stop offset="0.48" stopColor={colors.primaryDark} />
                          <Stop offset="1" stopColor={colors.primaryDeep} />
                        </LinearGradient>
                      </Defs>
                      <Rect
                        x="0"
                        y="0"
                        width="100%"
                        height="100%"
                        rx={17}
                        ry={17}
                        fill="url(#homeNearbyFill)"
                      />
                    </Svg>
                    <View pointerEvents="none" style={styles.heroCtaGloss} />
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.heroCtaMascotWrap,
                        {
                          transform: [
                            { translateY: mascotLift },
                            { rotate: mascotTilt },
                            { scale: mascotPop },
                          ],
                        },
                      ]}
                    >
                      <Image
                        source={HOME_ART.nearbyFlushy.source}
                        style={styles.heroCtaMascot}
                        resizeMode="contain"
                      />
                    </Animated.View>
                  </View>
                  </View>
                  {nearbyReady ? (
                    <Animated.View
                      style={[styles.heroCtaBadge, { transform: [{ scale: badgePop }] }]}
                    >
                      <Text style={styles.heroCtaBadgeText} numberOfLines={1}>
                        {formatOverviewCount(nearby.count)}
                      </Text>
                    </Animated.View>
                  ) : null}
                </View>
                <View style={styles.heroCtaRibbon}>
                  <Text
                    style={styles.heroCtaRibbonText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {nearbyReady
                      ? "quanh đây"
                      : nearby.loading
                        ? "Đang tìm…"
                        : "Xem quanh đây"}
                  </Text>
                </View>
              </TouchableOpacity>
              </Animated.View>
            </Animated.View>
          </View>
        </View>

        <View style={styles.bento}>
          <View style={[styles.cardBase, styles.favCard]}>
            <GradientBackdrop id="fcp-fav-grad" from="#FFF7FA" to="#FFE5EE">
              <View style={styles.favRing} />
            </GradientBackdrop>
            {favoritesLoaded ? (
              <View style={styles.favRow}>
                <View style={styles.favCopy}>
                  <Text style={[styles.eyebrow, styles.eyebrowBerry]} numberOfLines={1}>
                    Sổ tay yêu thích
                  </Text>
                  <View style={styles.favCountRow}>
                    <Text style={styles.cardNum}>{favorites.count}</Text>
                    <Text style={styles.cardUnit}>địa điểm</Text>
                  </View>
                  <Text style={styles.favSub} numberOfLines={2}>
                    {favoritesEmpty
                      ? "Thả tim để giữ chỗ quay lại nhé"
                      : "Những chốn bạn muốn quay lại"}
                  </Text>
                  <TouchableOpacity
                    style={styles.favCta}
                    onPress={favoritesEmpty ? onOpenNearby : onOpenFavorites}
                    hitSlop={8}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={
                      favoritesEmpty ? "Tìm WC gần đây" : "Mở sổ tay yêu thích"
                    }
                  >
                    <Text style={styles.favCtaText}>
                      {favoritesEmpty ? "Tìm WC gần đây" : "Mở sổ tay"}
                    </Text>
                    <AppIcon
                      name="arrow-right"
                      size={11}
                      color={colors.berry}
                      strokeWidth={2.4}
                    />
                  </TouchableOpacity>
                </View>
                <PostcardFan
                  names={favorites.names}
                  count={favorites.count}
                  narrow={narrow}
                  reducedMotion={reducedMotion}
                  active={active}
                />
              </View>
            ) : (
              <SkeletonPulse style={styles.favRow} label="Đang tải sổ tay yêu thích">
                <View style={styles.favCopy}>
                  <SkeletonBar
                    width={92}
                    height={10}
                    radius={5}
                    color="rgba(166,52,99,0.14)"
                  />
                  <SkeletonBar
                    width={64}
                    height={30}
                    radius={10}
                    color="rgba(166,52,99,0.14)"
                    style={styles.skelFavCount}
                  />
                  <SkeletonBar
                    width={128}
                    height={11}
                    radius={6}
                    color="rgba(166,52,99,0.12)"
                    style={styles.skelFavSub}
                  />
                  <SkeletonBar
                    width={82}
                    height={12}
                    radius={6}
                    color="rgba(166,52,99,0.12)"
                    style={styles.skelFavCta}
                  />
                </View>
                <View
                  style={[styles.fan, narrow && styles.fanNarrow]}
                  pointerEvents="none"
                >
                  {FAN_SKELETON_SLOTS.map((placement) => {
                    const isFront = placement === "front";
                    return (
                      <View
                        key={placement}
                        style={[
                          styles.postcard,
                          narrow && styles.postcardNarrow,
                          styles.postcardSkeleton,
                          { transform: fanTransform(placement, narrow) },
                        ]}
                      >
                        <View style={styles.postcardArtSkeleton} />
                        <View style={styles.postcapWrap}>
                          <View style={styles.postcardCapSkeleton} />
                        </View>
                        {isFront ? <View style={styles.stampSkeleton} /> : null}
                      </View>
                    );
                  })}
                </View>
              </SkeletonPulse>
            )}
          </View>

          <View style={styles.bentoRow}>
            <View style={[styles.cardBase, styles.journeyCard]}>
              <GradientBackdrop
                id="fcp-journey-grad"
                from="#FFFFFF"
                to="#F5F1FF"
                mid="#FFFFFF"
              >
                <View style={styles.journeyMark}>
                  <AppIcon name="star" size={20} color="rgba(25,184,176,0.35)" />
                </View>
              </GradientBackdrop>
              <View style={styles.journeyContent}>
                <View style={styles.journeyHead}>
                  <Text
                    style={[styles.eyebrow, narrow && styles.eyebrowJourneyNarrow]}
                    numberOfLines={1}
                  >
                    Hành trình
                  </Text>
                  {!journey.signedIn ? (
                    <View style={styles.guestPill}>
                      <Text style={styles.pillText}>Khách</Text>
                    </View>
                  ) : journey.loading ? (
                    <View style={styles.pillSkeleton} />
                  ) : journey.error ? null : (
                    <View style={styles.lvPill}>
                      <Text style={styles.pillText}>Lv.{journeyModel.levelNumber}</Text>
                    </View>
                  )}
                </View>

                {!journey.signedIn ? (
                  <>
                    <Text style={styles.guestTitle} numberOfLines={2}>
                      Lưu hành trình của bạn
                    </Text>
                    <Text style={styles.guestSub} numberOfLines={3}>
                      Đăng nhập để theo dõi cấp độ, XP và chuỗi ngày ghé WC.
                    </Text>
                    <TouchableOpacity
                      style={styles.guestCta}
                      onPress={onSignIn}
                      hitSlop={8}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="Đăng nhập để lưu hành trình"
                    >
                      <Text style={styles.guestCtaText}>Đăng nhập ngay</Text>
                      <AppIcon
                        name="arrow-right"
                        size={12}
                        color={colors.primaryDeep}
                        strokeWidth={2.4}
                      />
                    </TouchableOpacity>
                  </>
                ) : journey.loading ? (
                  <SkeletonPulse
                    style={styles.journeySkeleton}
                    label="Đang tải hành trình"
                  >
                    <View style={styles.journeyMid}>
                      <View style={styles.ringSkeleton} />
                      <View style={styles.journeyXp}>
                        <SkeletonBar
                          width={64}
                          height={11}
                          radius={5}
                          color="rgba(8,127,131,0.12)"
                        />
                        <SkeletonBar
                          width={48}
                          height={9}
                          radius={5}
                          color="rgba(8,127,131,0.10)"
                          style={styles.skelXpRest}
                        />
                      </View>
                    </View>
                    <SkeletonBar
                      width={96}
                      height={12}
                      radius={6}
                      color="rgba(8,127,131,0.12)"
                      style={styles.skelLevel}
                    />
                    <SkeletonBar
                      width={84}
                      height={24}
                      radius={12}
                      color="rgba(8,127,131,0.08)"
                      style={styles.skelStreak}
                    />
                  </SkeletonPulse>
                ) : journey.error ? (
                  <View style={styles.journeyErrorBody}>
                    <Text style={styles.journeyErrorText}>Chưa tải được hành trình</Text>
                    <TouchableOpacity
                      style={styles.journeyRetryBtn}
                      onPress={journey.onRetry}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Thử lại tải hành trình"
                    >
                      <Text style={styles.journeyRetryText}>Thử lại</Text>
                      <AppIcon
                        name="arrow-right"
                        size={11}
                        color={colors.primaryDeep}
                        strokeWidth={2.4}
                      />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    <View style={styles.journeyMid}>
                      <JourneyRing progress={journeyModel.progress} />
                      <View style={styles.journeyXp}>
                        <Text style={styles.xpVal} numberOfLines={1}>
                          {xpValue} <Text style={styles.xpUnit}>XP</Text>
                        </Text>
                        <Text
                          style={styles.xpRest}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {journeyModel.xpRemainingLabel}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={styles.journeyLevel}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {journeyModel.levelName}
                    </Text>
                    <View style={styles.streakPill}>
                      <AppIcon name="flame" size={12} color="#E8781A" />
                      <Text
                        style={styles.streakText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                      >
                        {journeyModel.streakLabel}
                      </Text>
                    </View>
                  </>
                )}
              </View>
            </View>

            <View style={styles.bentoStack}>
              <TouchableOpacity
                style={[
                  styles.cardBase,
                  styles.miniCard,
                  narrow && styles.miniCardNarrow,
                  styles.offlineCard,
                ]}
                onPress={onOpenOffline}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`${formatOverviewCount(
                  offline.savedCount,
                )} WC offline. Mở quản lý dữ liệu ngoại tuyến`}
              >
                <GradientBackdrop id="fcp-offline-grad" from="#EFFAFF" to="#D8F0FD" />
                <View style={[styles.miniIcon, narrow && styles.miniIconNarrow]}>
                  <AppIcon name="cloud-down" size={15} color={colors.skyDark} />
                </View>
                <View style={styles.miniCopy}>
                  {!offline.hydrated ? (
                    <SkeletonPulse
                      style={styles.miniSkeleton}
                      label="Đang tải dữ liệu ngoại tuyến"
                    >
                      <SkeletonBar
                        width={30}
                        height={20}
                        radius={6}
                        color="rgba(3,105,161,0.14)"
                      />
                      <SkeletonBar
                        width={62}
                        height={9}
                        radius={5}
                        color="rgba(3,105,161,0.12)"
                        style={styles.skelMiniLabel}
                      />
                      <SkeletonBar
                        width={72}
                        height={4}
                        radius={2}
                        color="rgba(3,105,161,0.14)"
                        style={styles.skelMiniBar}
                      />
                    </SkeletonPulse>
                  ) : (
                    <>
                      <Text style={styles.miniNum} numberOfLines={1}>
                        {formatOverviewCount(offline.savedCount)}
                      </Text>
                      <Text
                        style={styles.miniLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {offlineLabel}
                      </Text>
                      <View style={styles.miniBar}>
                        <View
                          style={[styles.miniBarFill, { width: `${meter.percent}%` }]}
                        />
                      </View>
                    </>
                  )}
                </View>
              </TouchableOpacity>

              <View
                style={[
                  styles.cardBase,
                  styles.miniCard,
                  narrow && styles.miniCardNarrow,
                  styles.contribCard,
                ]}
                accessible
                accessibilityLabel={`${contributions} đóng góp`}
              >
                <GradientBackdrop id="fcp-contrib-grad" from="#FFFBF2" to="#FFF0D3" />
                <View style={[styles.miniIcon, narrow && styles.miniIconNarrow]}>
                  <AppIcon name="medal" size={15} color={colors.amber} />
                </View>
                <View style={styles.miniCopy}>
                  {journey.signedIn && journey.loading ? (
                    <SkeletonPulse style={styles.miniSkeleton} label="Đang tải đóng góp">
                      <SkeletonBar
                        width={30}
                        height={20}
                        radius={6}
                        color="rgba(156,82,8,0.14)"
                      />
                      <SkeletonBar
                        width={54}
                        height={9}
                        radius={5}
                        color="rgba(156,82,8,0.12)"
                        style={styles.skelMiniLabel}
                      />
                      <SkeletonBar
                        width={44}
                        height={9}
                        radius={4}
                        color="rgba(156,82,8,0.12)"
                        style={styles.skelMiniStars}
                      />
                    </SkeletonPulse>
                  ) : (
                    <>
                      <Text style={styles.miniNum} numberOfLines={1}>
                        {contributions}
                      </Text>
                      <Text
                        style={styles.miniLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        đóng góp
                      </Text>
                      <View style={styles.ministars}>
                        {[0, 1, 2].map((index) => (
                          <View
                            key={index}
                            style={index < starCount ? undefined : styles.dimStar}
                          >
                            <AppIcon name="star" size={9} color={colors.starDeep} />
                          </View>
                        ))}
                      </View>
                    </>
                  )}
                </View>
              </View>
            </View>
          </View>

          <View style={[styles.cardBase, styles.trailCard]}>
            <View style={styles.trailHead}>
              <Text style={styles.eyebrow}>Vừa ghé</Text>
              <TouchableOpacity
                style={styles.trailMore}
                onPress={onOpenHistory}
                hitSlop={8}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Xem lịch sử 7 ngày qua"
              >
                <Text style={styles.trailMoreText}>7 ngày qua</Text>
                <AppIcon
                  name="arrow-right"
                  size={11}
                  color={colors.body}
                  strokeWidth={2.2}
                />
              </TouchableOpacity>
            </View>

            {!history.loaded ? (
              <SkeletonPulse
                style={styles.trailSkeleton}
                label="Đang tải hoạt động gần đây"
              >
                <View style={styles.trailPath}>
                  <View style={[styles.trailLine, { left: "17%", right: "17%" }]}>
                    {Array.from({ length: 9 }).map((_, index) => (
                      <View key={index} style={styles.trailDash} />
                    ))}
                  </View>
                  {[0, 1, 2].map((index) => (
                    <View key={index} style={styles.trailStop}>
                      <View style={styles.trailStampSkeleton} />
                      <SkeletonBar
                        width="72%"
                        height={10}
                        radius={5}
                        color="rgba(8,127,131,0.12)"
                        style={styles.skelTrailLabel}
                      />
                      <SkeletonBar
                        width="46%"
                        height={8}
                        radius={4}
                        color="rgba(8,127,131,0.10)"
                        style={styles.skelTrailTime}
                      />
                    </View>
                  ))}
                </View>
              </SkeletonPulse>
            ) : trail.length === 0 ? (
              <View style={styles.trailEmpty}>
                <Text style={styles.trailEmptyTitle}>
                  Chưa có hoạt động trong 7 ngày qua
                </Text>
                <Text style={styles.trailEmptySub}>
                  Lưu WC, check-in hoặc đánh giá để bắt đầu dấu chân của bạn.
                </Text>
              </View>
            ) : (
              <View style={styles.trailPath}>
                {trail.length > 1 ? (
                  <View
                    style={[
                      styles.trailLine,
                      { left: `${50 / trail.length}%`, right: `${50 / trail.length}%` },
                    ]}
                  >
                    {Array.from({ length: 9 }).map((_, index) => (
                      <View key={index} style={styles.trailDash} />
                    ))}
                  </View>
                ) : null}
                {trail.map((stop) => {
                  const tone = TONE_STYLES[stop.tone];
                  return (
                    <View
                      key={stop.id}
                      style={styles.trailStop}
                      accessible
                      accessibilityLabel={`${stop.label}, ${stop.timeLabel}`}
                    >
                      <View style={[styles.trailStamp, { backgroundColor: tone.bg }]}>
                        <AppIcon name={stop.icon} size={14} color={tone.color} />
                      </View>
                      <Text style={styles.trailLabel} numberOfLines={2}>
                        {stop.label}
                      </Text>
                      <Text style={styles.trailTime} numberOfLines={1}>
                        {stop.timeLabel}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surfaceTint,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingBottom: spacing.xl,
  },
  contentNarrow: {
    paddingLeft: 12,
    paddingRight: 12,
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 1,
    paddingBottom: 12,
    paddingHorizontal: 2,
  },
  sheetHeadNarrow: {
    gap: 6,
  },
  headCopy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  liveDotRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "rgba(31,191,143,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  liveDotRingOffline: {
    backgroundColor: "rgba(147,167,188,0.2)",
  },
  liveDotCore: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.6,
    color: colors.primaryDeep,
    textTransform: "uppercase",
  },
  eyebrowBerry: {
    color: colors.berry,
    letterSpacing: 0.5,
  },
  eyebrowJourneyNarrow: {
    letterSpacing: 0.16,
  },
  title: {
    marginTop: 5,
    marginBottom: 3,
    fontFamily: fonts.extraBold,
    fontSize: 21,
    lineHeight: 23,
    letterSpacing: -0.63,
    color: colors.ink,
  },
  titleNarrow: {
    fontSize: 20,
    lineHeight: 22,
  },
  sub: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: -0.055,
    color: colors.body,
  },
  offlineNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: colors.skySoft,
    borderWidth: 1,
    borderColor: "#C3E7FA",
  },
  offlineNoteText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.skyDark,
  },
  hero: {
    position: "relative",
    height: 262,
    borderRadius: 26,
    backgroundColor: "#D6F3EE",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.16,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 12 },
    elevation: 6,
  },
  heroClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 26,
    overflow: "hidden",
  },
  heroChip: {
    position: "absolute",
    top: 10,
    left: 10,
    zIndex: 4,
    height: 27,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.95)",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  heroChipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.ok,
  },
  heroChipText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.165,
    color: colors.primaryDeep,
  },
  heroSticker: {
    position: "absolute",
    top: 9,
    right: 10,
    zIndex: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: colors.sunny,
    borderWidth: 2,
    borderColor: colors.surface,
    transform: [{ rotate: "4deg" }],
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  heroStickerText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    lineHeight: 12,
    letterSpacing: 0.33,
    color: colors.amber,
  },
  heroPanel: {
    position: "absolute",
    left: 9,
    right: 9,
    bottom: 9,
    zIndex: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.95)",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.17,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 9 },
    elevation: 5,
  },
  heroStat: {
    flex: 1,
    minWidth: 0,
  },
  heroLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.6,
    color: colors.body,
  },
  heroNumRow: {
    position: "relative",
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
    marginTop: 1,
  },
  heroCountGhost: {
    opacity: 0,
  },
  heroCountLive: {
    position: "absolute",
    left: 0,
    top: 0,
    textAlign: "center",
  },
  heroCountPing: {
    position: "absolute",
    left: -14,
    top: -4,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(25,184,176,0.3)",
  },
  heroCountSpark: {
    position: "absolute",
    top: -3,
  },
  heroNum: {
    fontFamily: fonts.extraBold,
    fontSize: 34,
    lineHeight: 36,
    letterSpacing: -1.53,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  heroNumNarrow: {
    fontSize: 32,
    lineHeight: 34,
  },
  heroUnit: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.33,
    color: colors.body,
  },
  heroRetry: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    color: colors.primaryDark,
    textDecorationLine: "underline",
  },
  heroSkeletonWrap: {
    height: 36,
    justifyContent: "center",
    marginTop: 1,
  },
  heroCta: {
    alignItems: "center",
    flexGrow: 0,
    flexShrink: 0,
  },
  heroCtaTileWrap: {
    position: "relative",
  },
  heroCtaHalo: {
    position: "absolute",
    top: -5,
    left: -5,
    right: -5,
    bottom: -5,
    borderRadius: 23,
    borderWidth: 3,
    borderColor: "#35D6CC",
    backgroundColor: "rgba(53,214,204,0.22)",
  },
  heroCtaTile: {
    width: 56,
    height: 56,
    borderRadius: 18,
    // Màu đáy tối lộ ra 4dp dưới mặt tile -> cảm giác icon 3D bấm xuống được.
    backgroundColor: colors.primaryDeep,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 7 },
    elevation: 7,
  },
  heroCtaFace: {
    height: 52,
    borderRadius: 17,
    overflow: "hidden",
    backgroundColor: colors.primaryDark,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.34)",
  },
  heroCtaFill: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  heroCtaGloss: {
    position: "absolute",
    top: 3,
    left: 8,
    right: 8,
    height: 13,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  heroCtaMascotWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCtaMascot: {
    width: 47,
    height: 47,
  },
  heroCtaBadge: {
    position: "absolute",
    top: -5,
    right: -6,
    minWidth: 24,
    height: 21,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFC53D",
    borderWidth: 2,
    borderColor: colors.surface,
    shadowColor: "#8A5A00",
    shadowOpacity: 0.28,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  heroCtaBadgeText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: -0.22,
    color: "#5B3400",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  heroCtaRibbon: {
    marginTop: -9,
    height: 21,
    paddingHorizontal: 10,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: "rgba(25,184,176,0.68)",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.26,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  heroCtaRibbonText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: -0.12,
    color: colors.primaryDeep,
    includeFontPadding: false,
  },
  bento: {
    marginTop: 10,
    gap: 10,
  },
  bentoRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
  },
  bentoStack: {
    flexGrow: 0.92,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: 10,
  },
  cardBase: {
    position: "relative",
    borderRadius: 22,
    backgroundColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  cardClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 22,
    overflow: "hidden",
  },
  cardNum: {
    fontFamily: fonts.extraBold,
    fontSize: 33,
    lineHeight: 33,
    letterSpacing: -1.485,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  cardUnit: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.body,
  },
  favCard: {
    minHeight: 174,
    paddingTop: 14,
    paddingBottom: 14,
    paddingLeft: 14,
    paddingRight: 10,
    backgroundColor: "#FFF0F5",
    borderWidth: 1,
    borderColor: "#FFD5E2",
    shadowColor: colors.pinkDeep,
    shadowOpacity: 0.13,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  favRing: {
    position: "absolute",
    top: -46,
    right: -34,
    width: 126,
    height: 126,
    borderRadius: 63,
    borderWidth: 18,
    borderColor: "rgba(255,255,255,0.34)",
  },
  favRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  favCopy: {
    flex: 1,
    minWidth: 0,
  },
  favCountRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
    marginTop: 5,
  },
  favSub: {
    marginTop: 5,
    maxWidth: 136,
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14.5,
    letterSpacing: -0.055,
    color: colors.body,
  },
  favCta: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 3,
    marginTop: 8,
  },
  favCtaText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: -0.11,
    color: colors.berry,
  },
  fan: {
    width: 150,
    height: 146,
    flexGrow: 0,
    flexShrink: 0,
    position: "relative",
  },
  fanNarrow: {
    width: 142,
  },
  postcard: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 112,
    height: 138,
    paddingTop: 4,
    paddingBottom: 12,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    shadowColor: colors.berry,
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  postcardNarrow: {
    width: 104,
  },
  postcardFront: {
    shadowOpacity: 0.3,
    shadowRadius: 13,
    shadowOffset: { width: 0, height: 11 },
    elevation: 6,
  },
  postcardGhost: {
    backgroundColor: "#FFF2F6",
    opacity: 0.68,
    shadowOpacity: 0.06,
    elevation: 1,
  },
  postcardSkeleton: {
    backgroundColor: "rgba(255,255,255,0.72)",
    borderColor: "rgba(255,255,255,0.9)",
    shadowOpacity: 0.05,
    elevation: 1,
  },
  postcardArt: {
    height: 78,
    borderRadius: 7,
    overflow: "hidden",
    backgroundColor: colors.mint,
  },
  postcardArtGhost: {
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  postcardEmptyArt: {
    backgroundColor: "#FFE3EC",
    alignItems: "center",
    justifyContent: "center",
  },
  postcardArtSkeleton: {
    height: 78,
    borderRadius: 7,
    backgroundColor: "rgba(255,235,241,0.95)",
  },
  postcardCapSkeleton: {
    width: 54,
    height: 10,
    borderRadius: 5,
    alignSelf: "center",
    marginTop: 3,
    backgroundColor: "rgba(166,52,99,0.10)",
  },
  stampWrap: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 24,
    height: 24,
  },
  stamp: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.blushDeep,
    borderWidth: 1,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.berry,
    shadowOpacity: 0.24,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  stampSkeleton: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255,158,187,0.4)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
  },
  postcapWrap: {
    flex: 1,
    marginTop: 3,
    justifyContent: "center",
  },
  postcap: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.12,
    color: colors.ink,
    textAlign: "center",
    includeFontPadding: false,
  },
  skelFavCount: {
    marginTop: 6,
  },
  skelFavSub: {
    marginTop: 8,
  },
  skelFavCta: {
    marginTop: 9,
  },
  journeyCard: {
    flexGrow: 1.08,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 176,
    paddingTop: 11,
    paddingBottom: 11,
    paddingHorizontal: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#EAE4FB",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  journeyMark: {
    position: "absolute",
    top: 32,
    right: -16,
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(25,184,176,0.3)",
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-14deg" }],
  },
  journeyContent: {
    flex: 1,
  },
  journeyHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  lvPill: {
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  guestPill: {
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: "#F1ECFF",
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    lineHeight: 12,
    letterSpacing: -0.11,
    color: colors.primaryDeep,
    includeFontPadding: false,
  },
  pillSkeleton: {
    width: 32,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(8,127,131,0.10)",
  },
  journeyMid: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 9,
  },
  ringWrap: {
    width: 42,
    height: 42,
    flexGrow: 0,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  ringStar: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  journeyXp: {
    flex: 1,
    minWidth: 0,
  },
  xpVal: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    lineHeight: 15,
    letterSpacing: -0.3,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  xpUnit: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0,
    color: colors.body,
  },
  xpRest: {
    marginTop: 2,
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 13,
    color: colors.body,
  },
  journeyLevel: {
    marginTop: 7,
    fontFamily: fonts.extraBold,
    fontSize: 12,
    lineHeight: 14.5,
    letterSpacing: -0.24,
    color: colors.ink,
  },
  streakPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 3,
    height: 24,
    marginTop: "auto",
    paddingLeft: 5,
    paddingRight: 7,
    borderRadius: 12,
    backgroundColor: colors.amberBg,
    borderWidth: 1,
    borderColor: colors.amberLine,
  },
  streakText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 12,
    letterSpacing: -0.11,
    color: colors.amber,
    includeFontPadding: false,
  },
  guestTitle: {
    marginTop: 10,
    fontFamily: fonts.extraBold,
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: -0.26,
    color: colors.ink,
  },
  guestSub: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14.5,
    color: colors.body,
  },
  guestCta: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 3,
    marginTop: "auto",
  },
  guestCtaText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: -0.11,
    color: colors.primaryDeep,
  },
  journeySkeleton: {
    flex: 1,
    marginTop: 9,
  },
  ringSkeleton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(8,127,131,0.10)",
  },
  skelXpRest: {
    marginTop: 6,
  },
  skelLevel: {
    marginTop: 10,
  },
  skelStreak: {
    marginTop: 14,
  },
  journeyErrorBody: {
    flex: 1,
    justifyContent: "center",
  },
  journeyErrorText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.24,
    color: colors.ink,
  },
  journeyRetryBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 3,
    marginTop: 8,
  },
  journeyRetryText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    lineHeight: 13,
    color: colors.primaryDeep,
  },
  miniCard: {
    minHeight: 82,
    height: 82,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 9,
  },
  miniCardNarrow: {
    paddingHorizontal: 7,
    gap: 5,
  },
  offlineCard: {
    backgroundColor: "#E3F5FE",
    borderWidth: 1,
    borderColor: "#C3E7FA",
    shadowColor: colors.skyDark,
    shadowOpacity: 0.1,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 7 },
    elevation: 3,
  },
  contribCard: {
    height: 84,
    backgroundColor: "#FFF5E1",
    borderWidth: 1,
    borderColor: colors.amberLine,
    shadowColor: colors.amber,
    shadowOpacity: 0.09,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 7 },
    elevation: 3,
  },
  miniIcon: {
    width: 30,
    height: 30,
    flexGrow: 0,
    flexShrink: 0,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.1,
    shadowRadius: 4.5,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  miniIconNarrow: {
    width: 27,
    height: 27,
    borderRadius: 13.5,
  },
  miniCopy: {
    flex: 1,
    minWidth: 0,
  },
  miniNum: {
    fontFamily: fonts.extraBold,
    fontSize: 21,
    lineHeight: 21,
    letterSpacing: -0.84,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  miniLabel: {
    marginTop: 3,
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 12.5,
    letterSpacing: -0.11,
    color: colors.body,
  },
  miniBar: {
    height: 4,
    marginTop: 6,
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: "rgba(3,105,161,0.12)",
  },
  miniBarFill: {
    height: "100%",
    borderRadius: 2,
    backgroundColor: colors.skyDark,
    opacity: 0.75,
  },
  ministars: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: 5,
  },
  dimStar: {
    opacity: 0.35,
  },
  miniSkeleton: {
    width: "100%",
  },
  skelMiniLabel: {
    marginTop: 5,
  },
  skelMiniBar: {
    marginTop: 6,
  },
  skelMiniStars: {
    marginTop: 5,
  },
  trailCard: {
    paddingTop: 12,
    paddingBottom: 13,
    paddingHorizontal: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.07,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  trailHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 2,
    paddingBottom: 11,
  },
  trailMore: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  trailMoreText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 13,
    color: colors.body,
  },
  trailPath: {
    position: "relative",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 2,
  },
  trailLine: {
    position: "absolute",
    top: 16,
    zIndex: 0,
    height: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  trailDash: {
    width: 8,
    height: 2,
    borderRadius: 1,
    backgroundColor: "#C7E9E4",
  },
  trailStop: {
    flex: 1,
    minWidth: 0,
    zIndex: 1,
    alignItems: "center",
  },
  trailStamp: {
    width: 34,
    height: 34,
    borderRadius: 17,
    marginBottom: 6,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.13,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  trailLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13.5,
    letterSpacing: -0.165,
    color: colors.ink,
    textAlign: "center",
  },
  trailTime: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 13,
    color: colors.body,
    textAlign: "center",
  },
  trailSkeleton: {
    paddingBottom: 2,
  },
  trailStampSkeleton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    marginBottom: 6,
    backgroundColor: "rgba(8,127,131,0.10)",
  },
  skelTrailLabel: {
    marginTop: 0,
  },
  skelTrailTime: {
    marginTop: 5,
  },
  trailEmpty: {
    paddingTop: 4,
    paddingBottom: 6,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  trailEmptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.12,
    color: colors.ink,
    textAlign: "center",
  },
  trailEmptySub: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 15,
    color: colors.body,
    textAlign: "center",
  },
});
