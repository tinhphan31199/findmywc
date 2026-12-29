import { useId } from "react";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";

// Icon AI riêng của Flushy: quả cầu gradient teal -> tím, sparkle 4 cánh
// và quỹ đạo ánh sáng. Vẽ vector để sắc nét ở mọi mật độ, không thêm asset.
export function AiSparkIcon({ size = 44 }: { size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const orb = `aiOrb${uid}`;
  const spark = `aiSpark${uid}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 44 44" fill="none">
      <Defs>
        <LinearGradient
          id={orb}
          x1="5"
          y1="4"
          x2="40"
          y2="42"
          gradientUnits="userSpaceOnUse"
        >
          <Stop offset="0" stopColor="#2DE2D0" />
          <Stop offset="0.46" stopColor="#0E8F9E" />
          <Stop offset="1" stopColor="#6D5EF8" />
        </LinearGradient>
        <LinearGradient
          id={spark}
          x1="22"
          y1="8"
          x2="22"
          y2="34"
          gradientUnits="userSpaceOnUse"
        >
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#D9FBFF" />
        </LinearGradient>
      </Defs>
      <Circle cx="22" cy="22" r="21" fill={`url(#${orb})`} />
      <Circle
        cx="22"
        cy="22"
        r="20.2"
        stroke="#FFFFFF"
        strokeOpacity="0.3"
        strokeWidth="1.2"
      />
      <Path
        d="M8.8 29.2C12 34.8 18.2 37.9 24.5 36.6C28.6 35.8 32 33.6 34.2 30.4"
        stroke="#CFFAFE"
        strokeOpacity="0.55"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <Path
        d="M35.2 14.6C32.2 9.4 26.6 6.6 20.6 7.4"
        stroke="#FFFFFF"
        strokeOpacity="0.42"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <Path
        d="M22 8.5C22.95 14.9 27.1 19.05 33.5 20C27.1 20.95 22.95 25.1 22 31.5C21.05 25.1 16.9 20.95 10.5 20C16.9 19.05 21.05 14.9 22 8.5Z"
        fill={`url(#${spark})`}
      />
      <Path
        d="M32.2 26.6C32.6 29 34.1 30.5 36.5 30.9C34.1 31.3 32.6 32.8 32.2 35.2C31.8 32.8 30.3 31.3 27.9 30.9C30.3 30.5 31.8 29 32.2 26.6Z"
        fill="#FFFFFF"
        fillOpacity="0.96"
      />
      <Circle cx="11.3" cy="12.7" r="1.6" fill="#FFFFFF" fillOpacity="0.9" />
      <Circle cx="35.8" cy="13.8" r="1.1" fill="#B9F5FF" fillOpacity="0.85" />
    </Svg>
  );
}
