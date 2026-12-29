import { memo, useEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { colors, fonts } from "../../theme";

export type AppIconName =
  | "heart"
  | "arrow-right"
  | "arrow-up-right"
  | "x"
  | "check"
  | "star"
  | "cloud-down"
  | "medal"
  | "flame"
  | "sparkle"
  | "clock";

export function AppIcon({
  name,
  size = 16,
  color = colors.ink,
  strokeWidth = 2.2,
}: {
  name: AppIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const stroke = {
    stroke: color,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "heart" ? (
        <Path
          d="M12 20.2s-7.4-4.4-9.4-8.6C1.1 8.1 3.3 4.8 6.8 4.8c2 0 3.7 1 5.2 2.7 1.5-1.7 3.2-2.7 5.2-2.7 3.5 0 5.7 3.3 4.2 6.8-2 4.2-9.4 8.6-9.4 8.6Z"
          fill={color}
        />
      ) : null}
      {name === "arrow-right" ? (
        <Path d="M5 12h14M13 6l6 6-6 6" {...stroke} />
      ) : null}
      {name === "arrow-up-right" ? (
        <Path d="M7 17L17 7M8.5 7H17v8.5" {...stroke} />
      ) : null}
      {name === "x" ? <Path d="M6 6l12 12M18 6L6 18" {...stroke} /> : null}
      {name === "check" ? (
        <Path d="M5 12.5l4.4 4.4L19 7.5" {...stroke} />
      ) : null}
      {name === "star" ? (
        <Path
          d="M12 2.9l2.8 5.6 6.2 1-4.5 4.3 1.1 6.2L12 17.1 6.4 20l1.1-6.2L3 9.5l6.2-1L12 2.9Z"
          fill={color}
        />
      ) : null}
      {name === "cloud-down" ? (
        <>
          <Path
            d="M7 16.5h9.6a3.5 3.5 0 0 0 .4-6.98 5 5 0 0 0-9.6 1.4A2.85 2.85 0 0 0 7 16.5Z"
            {...stroke}
            strokeWidth={strokeWidth - 0.2}
          />
          <Path
            d="M12 10.8v6.2M9.4 14.4L12 17l2.6-2.6"
            {...stroke}
            strokeWidth={strokeWidth - 0.2}
          />
        </>
      ) : null}
      {name === "medal" ? (
        <>
          <Circle cx="12" cy="9" r="5" {...stroke} />
          <Path
            d="M9.2 13.4L7.4 21l4.6-2.5L16.6 21l-1.8-7.6"
            {...stroke}
            strokeWidth={strokeWidth - 0.2}
          />
          <Path
            d="M12 6.7l.9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2L9.1 8.8l2-.3.9-1.8Z"
            fill={color}
          />
        </>
      ) : null}
      {name === "flame" ? (
        <Path
          d="M12.4 2.8c.6 3.2-1.8 5-3.2 7.4-1.4-1-2-2.4-2-4-2.2 2-3.6 4.7-3.6 7.3 0 4.5 3.3 7.5 8.4 7.5 4.8 0 8.2-3 8.2-7.5 0-3.6-2.7-6.4-7.8-10.7Z"
          fill={color}
        />
      ) : null}
      {name === "sparkle" ? (
        <Path
          d="M12 2.8l2.2 6.4 6.4 2.2-6.4 2.2L12 20l-2.2-6.4L3.4 11.4l6.4-2.2L12 2.8Z"
          fill={color}
        />
      ) : null}
      {name === "clock" ? (
        <>
          <Circle cx="12" cy="12" r="8.4" {...stroke} />
          <Path d="M12 7.4V12l3.1 2" {...stroke} />
        </>
      ) : null}
    </Svg>
  );
}

export function PodLens() {
  return (
    <Svg width={46} height={46} viewBox="0 0 46 46">
      <Defs>
        <RadialGradient id="fcp-pod-lens" cx="38%" cy="30%" r="78%">
          <Stop offset="0%" stopColor="#F4FFFE" />
          <Stop offset="55%" stopColor="#D8F5F2" />
          <Stop offset="100%" stopColor="#B7EAE5" />
        </RadialGradient>
      </Defs>
      <Circle cx="23" cy="23" r="23" fill="url(#fcp-pod-lens)" />
      <Circle
        cx="23"
        cy="23"
        r="18"
        fill="none"
        stroke="#19B8B0"
        strokeWidth={1.2}
        opacity={0.26}
      />
      <Circle
        cx="23"
        cy="23"
        r="12"
        fill="none"
        stroke="#19B8B0"
        strokeWidth={1.3}
        strokeDasharray="2.6 3.6"
        opacity={0.5}
      />
      <Circle
        cx="23"
        cy="23"
        r="8.6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.5}
        opacity={0.72}
      />
      <Path
        d="M23 12.6c4.1 4.8 6.3 7.9 6.3 11.5a6.3 6.3 0 0 1-12.6 0c0-3.6 2.2-6.7 6.3-11.5Z"
        fill="#19B8B0"
      />
      <Path
        d="M19.8 20.6c.5-1.7 1.7-3 3.2-4.2"
        stroke="#FFFFFF"
        strokeOpacity={0.72}
        strokeWidth={1.5}
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx="20.2" cy="24.2" r="1.15" fill="#263B55" />
      <Circle cx="25.8" cy="24.2" r="1.15" fill="#263B55" />
      <Path
        d="M20.8 27.2c1.2 1.3 3.2 1.3 4.4 0"
        stroke="#263B55"
        strokeWidth={1.25}
        strokeLinecap="round"
        fill="none"
      />
      <Circle
        cx="41.2"
        cy="13.6"
        r="4.4"
        fill="#FF7A9E"
        stroke="#FFFFFF"
        strokeWidth={2}
      />
      <Circle
        cx="5.6"
        cy="32.4"
        r="3.8"
        fill="#FFB838"
        stroke="#FFFFFF"
        strokeWidth={1.8}
      />
    </Svg>
  );
}

function PinWc({ x, y, scale = 0.88 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Ellipse cx="18" cy="40.5" rx="9" ry="3" fill="#065F63" opacity={0.18} />
      <Path d="M18 42 8.8 29h18.4L18 42Z" fill="#087F83" />
      <Rect
        x="4"
        y="3"
        width="28"
        height="28"
        rx="10"
        fill="#087F83"
        stroke="#FFFFFF"
        strokeWidth="2.6"
      />
      <Circle cx="10.8" cy="9.8" r="2" fill="#FFFFFF" opacity={0.32} />
      <SvgText
        x="18"
        y="21.4"
        fill="#FFFFFF"
        fontSize="11"
        fontFamily={fonts.extraBold}
        textAnchor="middle"
      >
        WC
      </SvgText>
    </G>
  );
}

function PinHeart({ x, y, scale = 0.88 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Ellipse cx="18" cy="40.5" rx="9" ry="3" fill="#A63463" opacity={0.16} />
      <Path d="M18 42 8.8 29h18.4L18 42Z" fill="#F25D89" />
      <Rect
        x="4"
        y="3"
        width="28"
        height="28"
        rx="10"
        fill="#FF7A9E"
        stroke="#FFFFFF"
        strokeWidth="2.6"
      />
      <Path
        d="M18 23.8s-5.9-3.5-7.6-6.9c-1.2-2.5.4-5 3.1-5 1.7 0 3.1.9 4.5 2.4 1.4-1.5 2.8-2.4 4.5-2.4 2.7 0 4.3 2.5 3.1 5-1.7 3.4-7.6 6.9-7.6 6.9Z"
        fill="#FFFFFF"
      />
    </G>
  );
}

function PinStar({ x, y, scale = 0.88 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Ellipse cx="18" cy="40.5" rx="9" ry="3" fill="#9C5208" opacity={0.16} />
      <Path d="M18 42 8.8 29h18.4L18 42Z" fill="#E8A100" />
      <Rect
        x="4"
        y="3"
        width="28"
        height="28"
        rx="10"
        fill="#FFB838"
        stroke="#FFFFFF"
        strokeWidth="2.6"
      />
      <Path
        d="M18 8.7l2.4 4.8 5.3.8-3.8 3.7.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.8-3.7 5.3-.8L18 8.7Z"
        fill="#FFFFFF"
      />
    </G>
  );
}

function House({
  x,
  y,
  roof,
  body = "#FFFDF8",
}: {
  x: number;
  y: number;
  roof: string;
  body?: string;
}) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Rect x="-2" y="10" width="22" height="5" rx="2.5" fill="#087F83" opacity={0.06} />
      <Rect x="0" y="0" width="18" height="14" rx="3.5" fill={body} />
      <Path d="M-3 2L9 -6L21 2Z" fill={roof} />
      <Rect x="6.2" y="4.6" width="5.6" height="5" rx="1.6" fill="#FFFFFF" opacity={0.86} />
    </G>
  );
}

function Tree({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Rect x="-1.4" y="0" width="2.8" height="8" rx="1.4" fill="#B58E73" />
      <Circle cx="0" cy="0" r={r} fill="#7ED4B8" />
      <Circle cx={-r * 0.35} cy={-r * 0.35} r={r * 0.58} fill="#9BE1C8" opacity={0.8} />
    </G>
  );
}

export const CityDiorama = memo(function CityDiorama({
  animate = false,
}: {
  animate?: boolean;
}) {
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [heroW, setHeroW] = useState(346);
  const sweep = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const play = animate && appActive;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!play) {
      sweep.stopAnimation();
      pulse.stopAnimation();
      sweep.setValue(0);
      pulse.setValue(0);
      return;
    }
    const sweepLoop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: 5200,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const pulseLoop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1700,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    sweep.setValue(0);
    pulse.setValue(0);
    sweepLoop.start();
    pulseLoop.start();
    return () => {
      sweepLoop.stop();
      pulseLoop.stop();
    };
  }, [play, sweep, pulse]);

  const scale = Math.max(heroW / 346, 1);
  const centerX = heroW / 2;
  const centerY = 108 * scale - Math.max(0, (262 * scale - 262) / 2);
  const sweepSize = 120 * scale;
  const pulseSize = 32 * scale;

  return (
    <View
      style={styles.diorama}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setHeroW(e.nativeEvent.layout.width || 346)}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 346 262"
        preserveAspectRatio="xMidYMid slice"
      >
        <Defs>
          <RadialGradient id="fcp-diorama-bg" cx="48%" cy="36%" r="82%">
            <Stop offset="0%" stopColor="#F0FCFA" />
            <Stop offset="52%" stopColor="#DDF6F2" />
            <Stop offset="100%" stopColor="#C7EFEA" />
          </RadialGradient>
          <LinearGradient id="fcp-river" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#B8E9F0" />
            <Stop offset="100%" stopColor="#9BDCE7" />
          </LinearGradient>
          <LinearGradient id="fcp-block" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#FFFFFF" />
            <Stop offset="100%" stopColor="#F2FBF9" />
          </LinearGradient>
        </Defs>

        <Rect width="346" height="262" fill="url(#fcp-diorama-bg)" />
        <Path
          d="M-21 24 C52 -8 126 12 188 20 C256 28 310 4 368 26 L368 262 L-21 262Z"
          fill="#E9FAF6"
          opacity={0.72}
        />
        <Circle cx="314" cy="40" r="46" fill="#FFFFFF" opacity={0.3} />
        <Circle cx="18" cy="136" r="58" fill="#FFFFFF" opacity={0.2} />

        <Path
          d="M246 20 C266 10 292 20 298 42 C304 64 288 82 266 78 C244 74 234 42 246 20Z"
          fill="#C4EFDC"
          opacity={0.84}
        />
        <Path
          d="M104 178 C116 156 158 154 186 166 C214 178 228 202 210 224 L110 230 C92 212 94 192 104 178Z"
          fill="#BCECD7"
          opacity={0.88}
        />
        <Path
          d="M250 214 C270 200 308 208 326 230 L330 262 L240 262Z"
          fill="#BCECD7"
          opacity={0.74}
        />

        <Path
          d="M334 -8 C306 48 328 94 300 140 C280 174 248 190 234 212"
          stroke="url(#fcp-river)"
          strokeWidth={28}
          strokeLinecap="round"
          fill="none"
        />
        <Path
          d="M334 -8 C306 48 328 94 300 140 C280 174 248 190 234 212"
          stroke="#CDF2F5"
          strokeWidth={6}
          strokeLinecap="round"
          fill="none"
        />

        <Path
          d="M-10 112 C58 102 118 118 173 112 C232 106 290 86 356 98"
          stroke="#C4E8E3"
          strokeWidth={15}
          fill="none"
        />
        <Path
          d="M-10 112 C58 102 118 118 173 112 C232 106 290 86 356 98"
          stroke="#FFFFFF"
          strokeWidth={11}
          fill="none"
        />
        <Path
          d="M84 -10 C96 54 120 112 150 180 C162 208 170 238 176 270"
          stroke="#C4E8E3"
          strokeWidth={14}
          fill="none"
        />
        <Path
          d="M84 -10 C96 54 120 112 150 180 C162 208 170 238 176 270"
          stroke="#FFFFFF"
          strokeWidth={10}
          fill="none"
        />
        <Path
          d="M238 -6 C232 48 214 104 194 154 C184 180 176 210 172 240"
          stroke="#C4E8E3"
          strokeWidth={10}
          fill="none"
        />
        <Path
          d="M238 -6 C232 48 214 104 194 154 C184 180 176 210 172 240"
          stroke="#FFFFFF"
          strokeWidth={7}
          fill="none"
        />
        <Path
          d="M20 214 C88 190 150 202 230 224 C280 238 320 236 356 226"
          stroke="#C4E8E3"
          strokeWidth={10}
          fill="none"
        />
        <Path
          d="M20 214 C88 190 150 202 230 224 C280 238 320 236 356 226"
          stroke="#FFFFFF"
          strokeWidth={7}
          fill="none"
        />

        <Rect x="114" y="38" width="56" height="30" rx="10" fill="#087F83" opacity={0.06} />
        <Rect
          x="114"
          y="34"
          width="56"
          height="30"
          rx="10"
          fill="url(#fcp-block)"
          stroke="#DFF1EE"
          strokeWidth={1}
        />
        <Rect x="121" y="39" width="18" height="4" rx="2" fill="#DFF6F4" />
        <Rect x="121" y="48" width="28" height="4" rx="2" fill="#EDF9F7" />

        <Rect x="222" y="98" width="62" height="38" rx="11" fill="#087F83" opacity={0.06} />
        <Rect
          x="222"
          y="94"
          width="62"
          height="38"
          rx="11"
          fill="url(#fcp-block)"
          stroke="#DFF1EE"
          strokeWidth={1}
        />
        <Rect x="230" y="101" width="22" height="4" rx="2" fill="#FFE3C2" />
        <Rect x="230" y="111" width="34" height="4" rx="2" fill="#EDF9F7" />

        <Rect x="30" y="132" width="48" height="28" rx="9" fill="#087F83" opacity={0.06} />
        <Rect
          x="30"
          y="128"
          width="48"
          height="28"
          rx="9"
          fill="url(#fcp-block)"
          stroke="#DFF1EE"
          strokeWidth={1}
        />
        <Rect x="37" y="134" width="18" height="4" rx="2" fill="#E2D9FD" />

        <Rect x="182" y="126" width="36" height="30" rx="9" fill="#087F83" opacity={0.06} />
        <Rect
          x="182"
          y="122"
          width="36"
          height="30"
          rx="9"
          fill="url(#fcp-block)"
          stroke="#DFF1EE"
          strokeWidth={1}
        />
        <Rect x="188" y="129" width="14" height="4" rx="2" fill="#FFE3C2" />

        <House x={44} y={48} roof="#FF9EBB" body="#FFFDF8" />
        <House x={66} y={58} roof="#19B8B0" body="#FFF1C4" />
        <House x={236} y={46} roof="#FFB838" body="#FFFDF8" />
        <House x={260} y={57} roof="#9DDCF2" body="#FFE3C2" />
        <House x={34} y={130} roof="#19B8B0" body="#DFF6F4" />
        <House x={194} y={131} roof="#FF9EBB" body="#FFFDF8" />

        <Tree x={89.3} y={74.5} r={8.5} />
        <Tree x={83.8} y={78} r={5.4} />
        <Tree x={95} y={79} r={5} />
        <Tree x={27.2} y={83} r={7.4} />
        <Tree x={287.2} y={66} r={7.2} />
        <Tree x={21.2} y={179} r={7} />

        <Circle
          cx="173"
          cy="108"
          r="66"
          fill="none"
          stroke="#19B8B0"
          strokeOpacity={0.14}
          strokeWidth={1.4}
        />
        <Circle
          cx="173"
          cy="108"
          r="44"
          fill="#FFFFFF"
          fillOpacity={0.22}
          stroke="#19B8B0"
          strokeOpacity={0.24}
          strokeWidth={1.2}
          strokeDasharray="3 5"
        />
        <Circle
          cx="173"
          cy="108"
          r="24"
          fill="#19B8B0"
          fillOpacity={0.08}
          stroke="#19B8B0"
          strokeOpacity={0.38}
          strokeWidth={1.6}
        />
        <Path
          d="M169 97 C163 82 154 72 149 65"
          fill="none"
          stroke="#087F83"
          strokeOpacity={0.36}
          strokeWidth={2}
          strokeDasharray="1 5"
          strokeLinecap="round"
        />

        <Circle cx="173" cy="108" r="15" fill="#FFFFFF" fillOpacity={0.55} />
        <Circle
          cx="173"
          cy="108"
          r="9"
          fill="#FFFFFF"
          stroke="#19B8B0"
          strokeWidth={2.4}
        />
        <Circle cx="173" cy="108" r="4.5" fill="#087F83" />

        <PinWc x={59} y={59} />
        <PinWc x={127} y={35} />
        <PinHeart x={254} y={58} />
        <PinWc x={86} y={106} />
        <PinStar x={224} y={101} />
        <PinWc x={272} y={110} />

        <Rect x="155" y="122" width="36" height="18" rx="9" fill="#FFFFFF" />
        <SvgText
          x="173"
          y="134.5"
          fill={colors.ink}
          fontSize="11"
          fontFamily={fonts.bold}
          textAnchor="middle"
        >
          Bạn
        </SvgText>
      </Svg>

      <Animated.View
        style={[
          styles.sweep,
          {
            left: centerX - sweepSize / 2,
            top: centerY - sweepSize / 2,
            width: sweepSize,
            height: sweepSize,
            transform: [
              {
                rotate: sweep.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0deg", "360deg"],
                }),
              },
            ],
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 120 120">
          <Defs>
            <RadialGradient id="fcp-sweep-grad" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#19B8B0" stopOpacity={0.2} />
              <Stop offset="100%" stopColor="#19B8B0" stopOpacity={0.02} />
            </RadialGradient>
          </Defs>
          <Path
            d="M60 60 L113.4 34.6 A60 60 0 0 1 119 60 Z"
            fill="url(#fcp-sweep-grad)"
          />
          <Path
            d="M60 60 L113.4 34.6"
            stroke="#19B8B0"
            strokeOpacity={0.45}
            strokeWidth={1.4}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>

      {play ? (
        <Animated.View
          style={[
            styles.pulseRing,
            {
              left: centerX - pulseSize / 2,
              top: centerY - pulseSize / 2,
              width: pulseSize,
              height: pulseSize,
              borderRadius: pulseSize / 2,
              opacity: pulse.interpolate({
                inputRange: [0, 1],
                outputRange: [0.72, 0],
              }),
              transform: [
                {
                  scale: pulse.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.72, 1.7],
                  }),
                },
              ],
            },
          ]}
        />
      ) : null}
    </View>
  );
});

export type PostcardVariant = "ben-thanh" | "cafe" | "park";

export const PostcardArt = memo(function PostcardArt({
  variant,
}: {
  variant: PostcardVariant;
}) {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 76 60"
      preserveAspectRatio="xMidYMid slice"
    >
      {variant === "ben-thanh" ? (
        <>
          <Rect width="76" height="60" fill="#BFE6F7" />
          <Circle cx="60" cy="12" r="7" fill="#FFE08A" />
          <Circle cx="60" cy="12" r="11" fill="#FFF1C4" opacity={0.4} />
          <Rect x="0" y="47" width="76" height="13" fill="#D8F2E8" />
          <Rect x="6" y="31" width="19" height="21" rx="2" fill="#FFE3C2" />
          <Rect x="51" y="31" width="19" height="21" rx="2" fill="#BFEDEA" />
          <Rect x="19" y="27" width="38" height="25" rx="2" fill="#FFFDF7" />
          <Rect x="28" y="14" width="20" height="18" rx="2" fill="#FFFDF7" />
          <Path d="M26 15L38 5L50 15Z" fill="#23A6A0" />
          <Circle cx="38" cy="19" r="4" fill="#FFFFFF" stroke="#087F83" strokeWidth="1.1" />
          <Path d="M38 16.7V19l1.7 1.1" stroke="#087F83" strokeWidth="1" strokeLinecap="round" fill="none" />
          <Rect x="22" y="35" width="5" height="8" rx="1.5" fill="#9DDCF2" />
          <Rect x="30" y="35" width="5" height="8" rx="1.5" fill="#9DDCF2" />
          <Rect x="41" y="35" width="5" height="8" rx="1.5" fill="#9DDCF2" />
          <Rect x="49" y="35" width="5" height="8" rx="1.5" fill="#9DDCF2" />
          <Rect x="34" y="40" width="8" height="12" rx="4" fill="#087F83" />
          <Path d="M22 27h32" stroke="#FFD5E2" strokeWidth="1.4" />
          <Circle cx="11" cy="46" r="5" fill="#88D9B9" />
          <Rect x="10" y="48" width="2" height="6" rx="1" fill="#B58E73" />
          <Circle cx="66" cy="46" r="4.6" fill="#7ED4B8" />
          <Rect x="65" y="48" width="2" height="6" rx="1" fill="#B58E73" />
        </>
      ) : null}
      {variant === "cafe" ? (
        <>
          <Rect width="76" height="60" fill="#FFE3C2" />
          <Circle cx="61" cy="11" r="7" fill="#FFD18A" />
          <Circle cx="61" cy="11" r="11" fill="#FFF1C4" opacity={0.45} />
          <Path d="M0 44C14 37 28 40 40 44C52 48 64 42 76 37V60H0Z" fill="#FFC9D9" />
          <Rect x="0" y="51" width="76" height="9" fill="#FFD9E6" />
          <Rect x="11" y="21" width="54" height="33" rx="2" fill="#FFFDF8" />
          <Rect x="15" y="28" width="10" height="11" rx="2" fill="#BFE6F7" stroke="#FFFFFF" strokeWidth="1.4" />
          <Rect x="51" y="28" width="10" height="11" rx="2" fill="#BFE6F7" stroke="#FFFFFF" strokeWidth="1.4" />
          <Rect x="33" y="34" width="11" height="20" rx="3.5" fill="#087F83" />
          <Rect x="35.5" y="37" width="6" height="7" rx="1.6" fill="#CDF2F5" />
          <Rect x="8" y="20" width="60" height="6" rx="3" fill="#FF9EBB" />
          <Rect x="10" y="26" width="9" height="6" rx="1.6" fill="#FF7A9E" />
          <Rect x="19" y="26" width="9" height="6" rx="1.6" fill="#FFFDF8" />
          <Rect x="28" y="26" width="9" height="6" rx="1.6" fill="#FF7A9E" />
          <Rect x="37" y="26" width="9" height="6" rx="1.6" fill="#FFFDF8" />
          <Rect x="46" y="26" width="9" height="6" rx="1.6" fill="#FF7A9E" />
          <Rect x="55" y="26" width="9" height="6" rx="1.6" fill="#FFFDF8" />
          <Circle cx="13" cy="36" r="4" fill="#7ED4B8" />
          <Rect x="12" y="37" width="2" height="4" rx="1" fill="#B58E73" />
          <Circle cx="63" cy="39" r="4.4" fill="#88D9B9" />
          <Rect x="62" y="40" width="2" height="5" rx="1" fill="#B58E73" />
          <Rect x="27" y="13" width="22" height="8" rx="4" fill="#FFFDF8" />
          <Circle cx="31" cy="17" r="1.6" fill="#FF9EBB" />
          <Path d="M36 17h9" stroke="#19B8B0" strokeWidth="1.4" strokeLinecap="round" />
        </>
      ) : null}
      {variant === "park" ? (
        <>
          <Rect width="76" height="60" fill="#CDEFE5" />
          <Circle cx="61" cy="10" r="6.5" fill="#FFF1C4" />
          <Ellipse cx="46" cy="12" rx="10" ry="4" fill="#FFFFFF" opacity={0.88} />
          <Ellipse cx="54" cy="10.5" rx="7" ry="3.2" fill="#FFFFFF" opacity={0.88} />
          <Ellipse cx="38" cy="10.5" rx="6" ry="3" fill="#FFFFFF" opacity={0.88} />
          <Path d="M11 15q3.5-3.5 6.5 0q3-3.5 6.5 0" stroke="#5DB9E8" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          <Path d="M0 38C18 24 42 30 76 24V60H0Z" fill="#A7E3C4" />
          <Path d="M34 60C30 48 40 42 35 32C32 27 24 24 18 20" stroke="#FFFDF7" strokeWidth="6" strokeLinecap="round" fill="none" />
          <Path d="M67 39C62 43 56 45 50 46" stroke="#FFFDF7" strokeWidth="4" strokeLinecap="round" fill="none" />
          <Rect x="13" y="35" width="3" height="12" rx="1.5" fill="#B58E73" />
          <Circle cx="14.5" cy="31" r="8" fill="#6FCDB0" />
          <Circle cx="11" cy="28.5" r="5" fill="#9BE1C8" />
          <Rect x="62" y="37" width="3" height="12" rx="1.5" fill="#B58E73" />
          <Circle cx="63.5" cy="33" r="7.4" fill="#4DB89D" />
          <Circle cx="60" cy="30.5" r="4.4" fill="#7ED4B8" />
          <Rect x="44" y="39" width="18" height="4" rx="2" fill="#FFFDF8" />
          <Rect x="47" y="43" width="2.4" height="6" rx="1.2" fill="#B58E73" />
          <Rect x="56.6" y="43" width="2.4" height="6" rx="1.2" fill="#B58E73" />
          <Circle cx="26" cy="51" r="4" fill="#88D9B9" />
          <Circle cx="49" cy="54" r="5" fill="#7ED4B8" />
        </>
      ) : null}
    </Svg>
  );
});

const styles = StyleSheet.create({
  diorama: {
    ...StyleSheet.absoluteFillObject,
  },
  sweep: {
    position: "absolute",
  },
  pulseRing: {
    position: "absolute",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
});
