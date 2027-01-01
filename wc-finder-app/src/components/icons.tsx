import { Animated, StyleSheet, TouchableOpacity, View } from "react-native";
import { Path, Svg } from "react-native-svg";
import { colors } from "../theme";
import type { PlaceKind } from "../utils/placeIcon";
import { ArtIcon } from "./ArtIcon";

// Bộ icon Kawaii vẽ bằng View thuần (không cần react-native-svg):
// nét bo tròn chunky 2px + mặt cười/má hồng, đồng bộ với marker toy blocks.
// Vẽ thuần View nên iOS/Android render giống hệt nhau (emoji thì không).
//
// Props:
// - size: cạnh khung vuông (mọi tọa độ scale theo size/24).
// - color: màu nét + mắt (mặc định deep teal; focus pin trên nền teal
//   thì truyền colors.surface).
// - fill: màu thân đồ vật (mặc định trắng; nền teal thì "transparent").
export interface GlyphProps {
  size?: number;
  color?: string;
  fill?: string;
}

const BLUSH = colors.blushDeep;
const SKY = colors.sky;
const AQUA = colors.aqua;
const MINT = colors.mint;
const PEACH = colors.peach;

function Frame({ size, children }: { size: number; children: React.ReactNode }) {
  return <View style={{ width: size, height: size }}>{children}</View>;
}

function dot(x: number, y: number, d: number, bg: string) {
  return {
    position: "absolute" as const,
    left: x,
    top: y,
    width: d,
    height: d,
    borderRadius: d / 2,
    backgroundColor: bg,
  };
}

function bar(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  bg: string,
  border?: { w: number; color: string },
) {
  return {
    position: "absolute" as const,
    left: x,
    top: y,
    width: w,
    height: h,
    borderRadius: r,
    backgroundColor: bg,
    ...(border
      ? { borderWidth: border.w, borderColor: border.color }
      : null),
  };
}

// Bồn cầu mặt cười: két nước + mắt + má hồng + nắp teal + thân + chân đế.
export function ToiletGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Két nước */}
      <View style={bar(4 * u, 2 * u, 16 * u, 7 * u, 3 * u, fill, B)} />
      {/* Mắt */}
      <View style={dot(8.6 * u, 4.4 * u, 2 * u, color)} />
      <View style={dot(13.4 * u, 4.4 * u, 2 * u, color)} />
      {/* Má hồng */}
      <View style={bar(6.2 * u, 6 * u, 3 * u, 2 * u, 1 * u, BLUSH)} />
      <View style={bar(14.8 * u, 6 * u, 3 * u, 2 * u, 1 * u, BLUSH)} />
      {/* Miệng cười */}
      <View
        style={{
          position: "absolute",
          left: 10 * u,
          top: 5.6 * u,
          width: 4 * u,
          height: 2.6 * u,
          borderBottomWidth: 2,
          borderColor: color,
          borderRadius: 2 * u,
        }}
      />
      {/* Nắp teal */}
      <View style={bar(4 * u, 10.4 * u, 16 * u, 3 * u, 1.5 * u, color)} />
      {/* Thân bồn */}
      <View
        style={{
          position: "absolute",
          left: 5 * u,
          top: 12 * u,
          width: 14 * u,
          height: 7 * u,
          borderTopLeftRadius: 1 * u,
          borderTopRightRadius: 1 * u,
          borderBottomLeftRadius: 4 * u,
          borderBottomRightRadius: 4 * u,
          backgroundColor: fill,
          borderWidth: 2,
          borderColor: color,
        }}
      />
      {/* Chân đế */}
      <View style={bar(7 * u, 19 * u, 10 * u, 2.6 * u, 1.3 * u, color)} />
    </Frame>
  );
}

// Cửa hàng tiện lợi: mái hiên đào + viền festoon + cửa vòm mint.
export function StoreGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Thân nhà */}
      <View style={bar(4.5 * u, 8 * u, 15 * u, 13 * u, 2 * u, fill, B)} />
      {/* Mái hiên */}
      <View style={bar(3 * u, 2 * u, 18 * u, 5 * u, 2.5 * u, PEACH, B)} />
      {/* Diềm mái tròn */}
      <View style={dot(5 * u, 6 * u, 4 * u, PEACH)} />
      <View style={dot(10 * u, 6 * u, 4 * u, PEACH)} />
      <View style={dot(15 * u, 6 * u, 4 * u, PEACH)} />
      {/* Cửa sổ */}
      <View style={bar(6 * u, 10.5 * u, 3 * u, 3 * u, 1 * u, SKY)} />
      <View style={bar(15 * u, 10.5 * u, 3 * u, 3 * u, 1 * u, SKY)} />
      {/* Cửa vòm */}
      <View
        style={{
          position: "absolute",
          left: 9.6 * u,
          top: 14 * u,
          width: 4.8 * u,
          height: 7 * u,
          borderTopLeftRadius: 2.4 * u,
          borderTopRightRadius: 2.4 * u,
          borderBottomLeftRadius: 1 * u,
          borderBottomRightRadius: 1 * u,
          backgroundColor: MINT,
          borderWidth: 2,
          borderColor: color,
        }}
      />
    </Frame>
  );
}

// Siêu thị: xe đẩy (tay cầm + giỏ nan + bánh xe).
export function CartGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Tay cầm chữ L */}
      <View style={bar(2 * u, 3 * u, 7 * u, 2.6 * u, 1.3 * u, color)} />
      <View style={bar(6.6 * u, 3 * u, 2.6 * u, 5 * u, 1.3 * u, color)} />
      {/* Giỏ */}
      <View style={bar(8 * u, 6 * u, 14 * u, 9 * u, 2 * u, fill, B)} />
      {/* Nan giỏ */}
      <View style={bar(12 * u, 6 * u, 2 * u, 9 * u, 1 * u, AQUA)} />
      <View style={bar(16 * u, 6 * u, 2 * u, 9 * u, 1 * u, AQUA)} />
      {/* Bánh xe */}
      <View style={dot(9 * u, 17 * u, 4 * u, color)} />
      <View style={dot(16 * u, 17 * u, 4 * u, color)} />
    </Frame>
  );
}

// Trung tâm thương mại: tòa nhà + cửa sổ sky + cửa vòm.
export function MallGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      <View style={bar(6 * u, 2 * u, 12 * u, 19 * u, 2 * u, fill, B)} />
      {[5, 9, 13].map((y) =>
        [8.5, 12.5].map((x) => (
          <View key={`${x}-${y}`} style={bar(x * u, y * u, 3 * u, 3 * u, 1 * u, SKY)} />
        )),
      )}
      <View
        style={{
          position: "absolute",
          left: 10 * u,
          top: 16 * u,
          width: 4 * u,
          height: 5 * u,
          borderTopLeftRadius: 2 * u,
          borderTopRightRadius: 2 * u,
          backgroundColor: MINT,
        }}
      />
    </Frame>
  );
}

// Bách hóa: tháp + cánh bên đào.
export function DeptGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Cánh bên */}
      <View style={bar(2.5 * u, 9 * u, 6.5 * u, 12 * u, 2 * u, PEACH, B)} />
      {/* Tháp chính */}
      <View style={bar(9 * u, 3 * u, 12.5 * u, 18 * u, 2 * u, fill, B)} />
      {[6.5, 10.5, 14.5].map((y) =>
        [11.5, 15.5].map((x) => (
          <View key={`${x}-${y}`} style={bar(x * u, y * u, 2.6 * u, 2.6 * u, 1 * u, SKY)} />
        )),
      )}
      <View
        style={{
          position: "absolute",
          left: 12.8 * u,
          top: 16.5 * u,
          width: 4.6 * u,
          height: 4.5 * u,
          borderTopLeftRadius: 2.3 * u,
          borderTopRightRadius: 2.3 * u,
          backgroundColor: MINT,
        }}
      />
    </Frame>
  );
}

// Trạm xăng: cột bơm mặt cười + màn hình sky + vòi xăng bên phải.
export function GasGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Thân cột bơm */}
      <View style={bar(4.5 * u, 3 * u, 11 * u, 17.5 * u, 2.6 * u, fill, B)} />
      {/* Màn hình sky + giọt xăng mint */}
      <View style={bar(7 * u, 5.8 * u, 6 * u, 4.4 * u, 1.4 * u, SKY)} />
      <View style={bar(9.3 * u, 6.6 * u, 1.5 * u, 2.2 * u, 0.75 * u, MINT)} />
      {/* Mắt */}
      <View style={dot(7 * u, 12.9 * u, 2 * u, color)} />
      <View style={dot(11 * u, 12.9 * u, 2 * u, color)} />
      {/* Má hồng */}
      <View style={bar(6 * u, 14.9 * u, 1.6 * u, 1.2 * u, 0.6 * u, BLUSH)} />
      <View style={bar(12.4 * u, 14.9 * u, 1.6 * u, 1.2 * u, 0.6 * u, BLUSH)} />
      {/* Miệng cười */}
      <View
        style={{
          position: "absolute",
          left: 8.9 * u,
          top: 14.9 * u,
          width: 2.2 * u,
          height: 1.8 * u,
          borderBottomWidth: 2,
          borderColor: color,
          borderRadius: 2 * u,
        }}
      />
      {/* Vòi xăng: ống chữ L + đầu vòi */}
      <View style={bar(15.5 * u, 7.3 * u, 3.9 * u, 1.8 * u, 0.9 * u, color)} />
      <View style={bar(18.5 * u, 8.2 * u, 1.8 * u, 8.4 * u, 0.9 * u, color)} />
      <View style={bar(18 * u, 16.6 * u, 3.2 * u, 4.2 * u, 1.5 * u, color)} />
      {/* Chân đế */}
      <View style={bar(3 * u, 20.5 * u, 13 * u, 2.4 * u, 1.2 * u, color)} />
    </Frame>
  );
}

// Mapper: loại điểm (OSM shop sync) -> glyph Kawaii tương ứng.
// Cùng key với getPlaceIcon để hai hệ không bao giờ lệch nhau.
export function PlaceGlyph({
  kind,
  size = 24,
  color = colors.primaryDark,
  fill = colors.surface,
}: GlyphProps & { kind: PlaceKind }) {
  switch (kind) {
    case "CONVENIENCE_STORE":
      return <StoreGlyph size={size} color={color} fill={fill} />;
    case "SUPERMARKET":
      return <CartGlyph size={size} color={color} fill={fill} />;
    case "MALL":
      return <MallGlyph size={size} color={color} fill={fill} />;
    case "DEPARTMENT_STORE":
      return <DeptGlyph size={size} color={color} fill={fill} />;
    case "GAS_STATION":
      return <GasGlyph size={size} color={color} fill={fill} />;
    case "PRIVATE":
    case "PUBLIC":
    default:
      return <ToiletGlyph size={size} color={color} fill={fill} />;
  }
}

// Chevron vẽ tay bằng viền (nét L xoay 45°): crisp trên mọi font,
// thay ký tự ‹ › vốn render lệch giữa iOS/Android.
export function Chevron({
  direction = "left",
  size = 14,
  color = colors.primaryDark,
}: {
  direction?: "left" | "right" | "down";
  size?: number;
  color?: string;
}) {
  const left = direction === "left";
  const down = direction === "down";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderColor: color,
        ...(left
          ? { borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 2 }
          : down
            ? { borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 2 }
            : { borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 2 }),
        transform: [{ rotate: "45deg" }],
        marginLeft: left ? size * 0.2 : 0,
        marginRight: left || down ? 0 : size * 0.2,
        marginBottom: down ? size * 0.25 : 0,
      }}
    />
  );
}

// Chuông thông báo: núm + vòm + đai + quả lắc.
export function BellGlyph({
  size = 24,
  color = colors.primaryDark,
  fill = colors.surface,
}: GlyphProps) {
  const u = size / 24;
  return (
    <Frame size={size}>
      {/* Núm */}
      <View style={dot(10.5 * u, 1.2 * u, 3 * u, color)} />
      {/* Vòm chuông */}
      <View
        style={{
          position: "absolute",
          left: 5 * u,
          top: 4 * u,
          width: 14 * u,
          height: 12 * u,
          borderTopLeftRadius: 7 * u,
          borderTopRightRadius: 7 * u,
          borderBottomLeftRadius: 2 * u,
          borderBottomRightRadius: 2 * u,
          backgroundColor: fill,
          borderWidth: 2,
          borderColor: color,
        }}
      />
      {/* Đai */}
      <View style={bar(4 * u, 15 * u, 16 * u, 3 * u, 1.5 * u, color)} />
      {/* Quả lắc */}
      <View style={dot(10 * u, 18.4 * u, 4 * u, color)} />
    </Frame>
  );
}

// Tim vẽ tay: 2 vòng tròn + ô vuông xoay 45° (thay ♥ text lệch nét).
export function HeartGlyph({
  size = 24,
  color = colors.danger,
}: {
  size?: number;
  color?: string;
}) {
  const u = size / 24;
  return (
    <View style={{ width: size, height: size }}>
      <View style={dot(1 * u, 2 * u, 11.5 * u, color)} />
      <View style={dot(11.5 * u, 2 * u, 11.5 * u, color)} />
      <View
        style={{
          position: "absolute",
          left: 6.25 * u,
          top: 5.5 * u,
          width: 11.5 * u,
          height: 11.5 * u,
          backgroundColor: color,
          transform: [{ rotate: "45deg" }],
        }}
      />
    </View>
  );
}

// Máy ảnh: thân bo tròn + ống kính + đèn nháy (thay 📷/📸).
export function CameraGlyph({
  size = 22,
  color = colors.primaryDark,
  fill = colors.surface,
}: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Đỉnh camera */}
      <View style={bar(8 * u, 3.5 * u, 8 * u, 4 * u, 1.5 * u, color)} />
      {/* Thân máy */}
      <View style={bar(2 * u, 6 * u, 20 * u, 14 * u, 3 * u, fill, B)} />
      {/* Ống kính */}
      <View
        style={{
          position: "absolute",
          left: 7.5 * u,
          top: 9 * u,
          width: 9 * u,
          height: 9 * u,
          borderRadius: 4.5 * u,
          borderWidth: 2,
          borderColor: color,
        }}
      />
      <View style={dot(11 * u, 12.5 * u, 2 * u, color)} />
      {/* Đèn nháy */}
      <View style={dot(17.5 * u, 8 * u, 1.8 * u, color)} />
    </Frame>
  );
}

// Ảnh thư viện: 2 khung ảnh xếp lớp + mặt trời + đồi núi (thay 🖼️).
export function PhotoGlyph({
  size = 22,
  color = colors.primaryDark,
  fill = colors.surface,
}: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Khung sau lệch lên phải */}
      <View style={bar(7 * u, 3 * u, 14 * u, 11 * u, 3 * u, colors.aqua, B)} />
      {/* Khung trước */}
      <View style={bar(3 * u, 6.5 * u, 18 * u, 14 * u, 3.5 * u, fill, B)} />
      {/* Mặt trời */}
      <View style={dot(14.5 * u, 9.5 * u, 3.6 * u, color)} />
      {/* Đồi núi */}
      <View
        style={{
          position: "absolute",
          left: 6 * u,
          top: 13 * u,
          width: 0,
          height: 0,
          borderLeftWidth: 3.5 * u,
          borderRightWidth: 3.5 * u,
          borderBottomWidth: 5 * u,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderBottomColor: colors.aqua,
        }}
      />
    </Frame>
  );
}

// Logo Google chính thức (4 màu) cho nút đăng nhập — SVG, đúng brand.
export function GoogleGlyph({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path
        fill="#4285F4"
        d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
      />
      <Path
        fill="#34A853"
        d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"
      />
      <Path
        fill="#FBBC05"
        d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34C2.85 17.09 2 20.45 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"
      />
      <Path
        fill="#EA4335"
        d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"
      />
    </Svg>
  );
}

// Chữ X vẽ tay (2 nét xoay ±45°): thay ký tự ✕ vốn render lệch font.
export function XMark({
  size = 16,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const bar = {
    position: "absolute" as const,
    width: size,
    height: 3,
    borderRadius: 2,
    backgroundColor: color,
  };
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={[bar, { transform: [{ rotate: "45deg" }] }]} />
      <View style={[bar, { transform: [{ rotate: "-45deg" }] }]} />
    </View>
  );
}

// Dấu + vẽ tay: thay ký tự ＋ (zoom rail, FAQ, check-in).
export function PlusGlyph({
  size = 18,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const t = Math.max(2, Math.round(size / 7));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View
        style={{ position: "absolute", width: size, height: t, borderRadius: t / 2, backgroundColor: color }}
      />
      <View
        style={{ position: "absolute", width: t, height: size, borderRadius: t / 2, backgroundColor: color }}
      />
    </View>
  );
}

// Dấu − vẽ tay: một thanh ngang, cùng độ dày nét với PlusGlyph.
export function MinusGlyph({
  size = 18,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const t = Math.max(2, Math.round(size / 7));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: size, height: t, borderRadius: t / 2, backgroundColor: color }} />
    </View>
  );
}

// Kính ngắm GPS: vòng tròn + chấm tâm + 4 vạch chuẩn (thay ◎/⌖).
export function GpsGlyph({
  size = 18,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const ring = size * 0.8;
  const tick = size * 0.16;
  const t = Math.max(2, Math.round(size / 9));
  const tickStyle = (extra: object) => ({
    position: "absolute" as const,
    width: t,
    height: tick,
    borderRadius: t / 2,
    backgroundColor: color,
    ...extra,
  });
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: "absolute",
          left: (size - ring) / 2,
          top: (size - ring) / 2,
          width: ring,
          height: ring,
          borderRadius: ring / 2,
          borderWidth: t,
          borderColor: color,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: size / 2 - size * 0.09,
          top: size / 2 - size * 0.09,
          width: size * 0.18,
          height: size * 0.18,
          borderRadius: size * 0.09,
          backgroundColor: color,
        }}
      />
      <View style={tickStyle({ left: size / 2 - t / 2, top: 0 })} />
      <View style={tickStyle({ left: size / 2 - t / 2, bottom: 0 })} />
      <View style={tickStyle({ left: 0, top: size / 2 - t / 2, width: tick, height: t })} />
      <View style={tickStyle({ right: 0, top: size / 2 - t / 2, width: tick, height: t })} />
    </View>
  );
}

// La bàn kiểu Google Maps: vòng tròn + kim đỏ (bắc) / xám (nam).
// rotation là Animated.Value (độ, đã unwrap liên tục) — kim quay bằng
// native driver, không re-render mỗi lần cảm biến cập nhật.
export function CompassGlyph({
  size = 22,
  color = colors.primaryDark,
  northColor = colors.closed,
  rotation,
}: {
  size?: number;
  color?: string;
  northColor?: string;
  rotation?: Animated.Value;
}) {
  const t = Math.max(2, Math.round(size / 10));
  const nw = Math.max(4, Math.round(size * 0.44));
  const nh = Math.max(6, Math.round(size * 0.64));
  const needle = (
    <View style={{ width: nw, height: nh, alignItems: "center" }}>
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: nw / 2,
          borderRightWidth: nw / 2,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderBottomWidth: nh / 2,
          borderBottomColor: northColor,
        }}
      />
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: nw / 2,
          borderRightWidth: nw / 2,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderTopWidth: nh / 2,
          borderTopColor: color,
        }}
      />
    </View>
  );
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: t,
          borderColor: color,
        }}
      />
      {rotation ? (
        <Animated.View
          style={{
            transform: [
              {
                rotate: rotation.interpolate({
                  inputRange: [-10800, 10800],
                  outputRange: ["-10800deg", "10800deg"],
                }),
              },
            ],
          }}
        >
          {needle}
        </Animated.View>
      ) : (
        needle
      )}
    </View>
  );
}

// Đồng hồ: vòng tròn + kim giờ/phút (thay ◷).
export function ClockGlyph({
  size = 22,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const t = Math.max(2, Math.round(size / 9));
  const hand = (extra: object) => ({
    position: "absolute" as const,
    borderRadius: t / 2,
    backgroundColor: color,
    ...extra,
  });
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: t,
          borderColor: color,
        }}
      />
      <View style={hand({ left: size / 2 - t / 2, top: size * 0.24, width: t, height: size * 0.28 })} />
      <View
        style={hand({
          left: size / 2 - t / 2,
          top: size / 2 - t / 2,
          width: size * 0.24,
          height: t,
        })}
      />
    </View>
  );
}

// Phong bì: khung thư + nắp chữ V (thay ✉).
export function MailGlyph({
  size = 20,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const t = Math.max(2, Math.round(size / 9));
  const w = size;
  const h = size * 0.72;
  const flap = w * 0.58;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View
        style={{
          width: w,
          height: h,
          borderRadius: size * 0.14,
          borderWidth: t,
          borderColor: color,
        }}
      />
      <View
        style={{
          position: "absolute",
          top: size / 2 - h / 2 + h * 0.12,
          width: flap,
          height: t,
          borderRadius: t / 2,
          backgroundColor: color,
          transform: [{ rotate: "30deg" }],
        }}
      />
      <View
        style={{
          position: "absolute",
          top: size / 2 - h / 2 + h * 0.12,
          width: flap,
          height: t,
          borderRadius: t / 2,
          backgroundColor: color,
          transform: [{ rotate: "-30deg" }],
        }}
      />
    </View>
  );
}

// Cờ báo lỗi: cột + lá cờ tam giác (thay ⚑).
export function FlagGlyph({
  size = 20,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const t = Math.max(2, Math.round(size / 9));
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: "absolute",
          left: size * 0.18,
          top: 0,
          width: t,
          height: size,
          borderRadius: t / 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: size * 0.18,
          top: size * 0.08,
          width: 0,
          height: 0,
          borderTopWidth: size * 0.18,
          borderBottomWidth: size * 0.18,
          borderLeftWidth: size * 0.58,
          borderTopColor: "transparent",
          borderBottomColor: "transparent",
          borderLeftColor: color,
        }}
      />
    </View>
  );
}
// Bánh răng cài đặt: 4 nanh chéo + vành rỗng giữa (thay ⚙).
export function GearGlyph({
  size = 18,
  color = colors.primaryDark,
  fill = colors.surface,
}: GlyphProps) {
  const t = Math.max(2, Math.round(size / 7));
  const tooth = (deg: number) => (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: (size - t) / 2,
        width: size,
        height: t,
        borderRadius: t / 2,
        backgroundColor: color,
        transform: [{ rotate: `${deg}deg` }],
      }}
    />
  );
  return (
    <View style={{ width: size, height: size }}>
      {tooth(0)}
      {tooth(45)}
      {tooth(90)}
      {tooth(135)}
      <View
        style={{
          position: "absolute",
          left: size * 0.16,
          top: size * 0.16,
          width: size * 0.68,
          height: size * 0.68,
          borderRadius: size * 0.34,
          backgroundColor: fill,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: size * 0.34,
          top: size * 0.34,
          width: size * 0.32,
          height: size * 0.32,
          borderRadius: size * 0.16,
          borderWidth: t,
          borderColor: color,
        }}
      />
    </View>
  );
}

// Quán cà phê: tách mặt cười + quai + hơi nước sky + đĩa lót.
export function CoffeeGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Hơi nước */}
      <View style={bar(8.2 * u, 1.2 * u, 2 * u, 3.4 * u, 1 * u, SKY)} />
      <View style={bar(13.6 * u, 1.2 * u, 2 * u, 3.4 * u, 1 * u, SKY)} />
      {/* Quai tách */}
      <View style={bar(15.4 * u, 9.6 * u, 5.8 * u, 6.2 * u, 3.1 * u, fill, B)} />
      {/* Thân tách */}
      <View
        style={{
          position: "absolute",
          left: 4.4 * u,
          top: 7.4 * u,
          width: 12.8 * u,
          height: 11.8 * u,
          borderTopLeftRadius: 1.6 * u,
          borderTopRightRadius: 1.6 * u,
          borderBottomLeftRadius: 6 * u,
          borderBottomRightRadius: 6 * u,
          backgroundColor: fill,
          borderWidth: 2,
          borderColor: color,
        }}
      />
      {/* Mặt cà phê */}
      <View style={bar(6.4 * u, 9.4 * u, 8.8 * u, 2.2 * u, 1.1 * u, PEACH)} />
      {/* Mắt */}
      <View style={dot(7.75 * u, 12.3 * u, 1.9 * u, color)} />
      <View style={dot(11.95 * u, 12.3 * u, 1.9 * u, color)} />
      {/* Má hồng */}
      <View style={bar(6.6 * u, 14.3 * u, 2.2 * u, 1.4 * u, 0.7 * u, BLUSH)} />
      <View style={bar(12.8 * u, 14.3 * u, 2.2 * u, 1.4 * u, 0.7 * u, BLUSH)} />
      {/* Miệng cười */}
      <View
        style={{
          position: "absolute",
          left: 9.4 * u,
          top: 14.2 * u,
          width: 2.8 * u,
          height: 2.1 * u,
          borderBottomWidth: 2,
          borderColor: color,
          borderRadius: 1.8 * u,
        }}
      />
      {/* Đĩa lót */}
      <View style={bar(3.2 * u, 19.3 * u, 15.2 * u, 2.4 * u, 1.2 * u, color)} />
    </Frame>
  );
}

// Nhà hàng: tô mặt cười + vành đào + hơi nước sky + chân tô.
export function FoodGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Hơi nước */}
      <View style={bar(8.2 * u, 1.2 * u, 2 * u, 3.2 * u, 1 * u, SKY)} />
      <View style={bar(13.6 * u, 1.2 * u, 2 * u, 3.2 * u, 1 * u, SKY)} />
      {/* Thân tô */}
      <View
        style={{
          position: "absolute",
          left: 3 * u,
          top: 8.6 * u,
          width: 18 * u,
          height: 11 * u,
          borderTopLeftRadius: 2 * u,
          borderTopRightRadius: 2 * u,
          borderBottomLeftRadius: 8.2 * u,
          borderBottomRightRadius: 8.2 * u,
          backgroundColor: fill,
          borderWidth: 2,
          borderColor: color,
        }}
      />
      {/* Vành tô */}
      <View style={bar(2.4 * u, 7.4 * u, 19.2 * u, 3.6 * u, 1.8 * u, PEACH, B)} />
      {/* Mắt */}
      <View style={dot(8.2 * u, 12.5 * u, 1.9 * u, color)} />
      <View style={dot(13.9 * u, 12.5 * u, 1.9 * u, color)} />
      {/* Má hồng */}
      <View style={bar(6.4 * u, 14.5 * u, 2.2 * u, 1.4 * u, 0.7 * u, BLUSH)} />
      <View style={bar(15.4 * u, 14.5 * u, 2.2 * u, 1.4 * u, 0.7 * u, BLUSH)} />
      {/* Miệng cười */}
      <View
        style={{
          position: "absolute",
          left: 10.4 * u,
          top: 14.3 * u,
          width: 3.2 * u,
          height: 2.2 * u,
          borderBottomWidth: 2,
          borderColor: color,
          borderRadius: 1.8 * u,
        }}
      />
      {/* Chân tô */}
      <View style={bar(9 * u, 19.8 * u, 6 * u, 2.2 * u, 1.1 * u, color)} />
    </Frame>
  );
}

// Xe buýt / bến tàu: xe mặt cười + kính sky + dải mint + bánh xe có trục.
export function BusGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Thân xe */}
      <View style={bar(3.2 * u, 4.2 * u, 17.6 * u, 14.6 * u, 4 * u, fill, B)} />
      {/* Kính trước có mặt cười */}
      <View style={bar(5.8 * u, 6.2 * u, 12.4 * u, 5.6 * u, 2 * u, SKY)} />
      <View style={dot(8.4 * u, 7.8 * u, 1.9 * u, color)} />
      <View style={dot(13.7 * u, 7.8 * u, 1.9 * u, color)} />
      <View
        style={{
          position: "absolute",
          left: 10.5 * u,
          top: 9.3 * u,
          width: 3 * u,
          height: 1.5 * u,
          borderBottomWidth: 2,
          borderColor: color,
          borderRadius: 1.4 * u,
        }}
      />
      {/* Dải mint */}
      <View style={bar(5.8 * u, 12.4 * u, 12.4 * u, 1.8 * u, 0.9 * u, MINT)} />
      {/* Đèn xe */}
      <View style={dot(6.6 * u, 14.9 * u, 1.8 * u, PEACH)} />
      <View style={dot(15.6 * u, 14.9 * u, 1.8 * u, PEACH)} />
      {/* Bánh xe */}
      <View style={dot(6.2 * u, 17.4 * u, 4.6 * u, color)} />
      <View style={dot(13.2 * u, 17.4 * u, 4.6 * u, color)} />
      <View style={dot(7.5 * u, 18.7 * u, 2 * u, fill)} />
      <View style={dot(14.5 * u, 18.7 * u, 2 * u, fill)} />
    </Frame>
  );
}

// Công viên: cây mặt cười + thân đào + bụi cỏ aqua.
export function ParkGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Thân cây */}
      <View style={bar(10.4 * u, 14 * u, 3.2 * u, 7.2 * u, 1.4 * u, PEACH, B)} />
      {/* Tán lá */}
      <View
        style={{
          position: "absolute",
          left: 3.6 * u,
          top: 1.6 * u,
          width: 16.8 * u,
          height: 16.8 * u,
          borderRadius: 8.4 * u,
          backgroundColor: MINT,
          borderWidth: 2,
          borderColor: color,
        }}
      />
      {/* Mắt */}
      <View style={dot(8.7 * u, 8.3 * u, 1.9 * u, color)} />
      <View style={dot(13.4 * u, 8.3 * u, 1.9 * u, color)} />
      {/* Má hồng */}
      <View style={bar(6.9 * u, 10.4 * u, 2.2 * u, 1.4 * u, 0.7 * u, BLUSH)} />
      <View style={bar(14.9 * u, 10.4 * u, 2.2 * u, 1.4 * u, 0.7 * u, BLUSH)} />
      {/* Miệng cười */}
      <View
        style={{
          position: "absolute",
          left: 10.3 * u,
          top: 10 * u,
          width: 3.4 * u,
          height: 2.4 * u,
          borderBottomWidth: 2,
          borderColor: color,
          borderRadius: 1.8 * u,
        }}
      />
      {/* Bụi cỏ */}
      <View style={bar(4.5 * u, 20.8 * u, 4 * u, 1.8 * u, 0.9 * u, AQUA)} />
      <View style={bar(15.5 * u, 20.8 * u, 4 * u, 1.8 * u, 0.9 * u, AQUA)} />
    </Frame>
  );
}

// Bệnh viện: tòa nhà + biển tròn chữ thập + cửa vòm mint + cửa sổ sky.
export function HospitalGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      {/* Tòa nhà */}
      <View style={bar(4.4 * u, 6 * u, 15.2 * u, 15.2 * u, 3 * u, fill, B)} />
      {/* Cửa sổ */}
      <View style={bar(6.6 * u, 13.2 * u, 2.8 * u, 2.8 * u, 1 * u, SKY)} />
      <View style={bar(14.6 * u, 13.2 * u, 2.8 * u, 2.8 * u, 1 * u, SKY)} />
      {/* Cửa vòm */}
      <View
        style={{
          position: "absolute",
          left: 9.8 * u,
          top: 15.8 * u,
          width: 4.4 * u,
          height: 5.4 * u,
          borderTopLeftRadius: 2.2 * u,
          borderTopRightRadius: 2.2 * u,
          backgroundColor: MINT,
        }}
      />
      {/* Biển tròn + chữ thập */}
      <View style={bar(8 * u, 3.4 * u, 8 * u, 8 * u, 4 * u, colors.surface, B)} />
      <View style={bar(11.2 * u, 5.4 * u, 1.6 * u, 4 * u, 0.8 * u, colors.closed)} />
      <View style={bar(10 * u, 6.6 * u, 4 * u, 1.6 * u, 0.8 * u, colors.closed)} />
    </Frame>
  );
}

// Khác: khung bo tròn + 3 chấm mặt cười.
export function MoreGlyph({ size = 24, color = colors.primaryDark, fill = colors.surface }: GlyphProps) {
  const u = size / 24;
  const B = { w: 2, color };
  return (
    <Frame size={size}>
      <View style={bar(3.6 * u, 5.4 * u, 16.8 * u, 13.6 * u, 4.6 * u, fill, B)} />
      <View style={dot(6.9 * u, 10.8 * u, 2.4 * u, color)} />
      <View style={dot(10.8 * u, 10.8 * u, 2.4 * u, color)} />
      <View style={dot(14.7 * u, 10.8 * u, 2.4 * u, color)} />
    </Frame>
  );
}

// Micro cho tìm kiếm bằng giọng nói + nút dừng khi đang nghe.
export function MicGlyph({
  size = 22,
  color = colors.primaryDeep,
  fill = colors.surface,
}: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3.2C10.2 3.2 8.8 4.6 8.8 6.4V12C8.8 13.8 10.2 15.2 12 15.2C13.8 15.2 15.2 13.8 15.2 12V6.4C15.2 4.6 13.8 3.2 12 3.2Z"
        fill={fill}
        stroke={color}
        strokeWidth="2"
      />
      <Path
        d="M5.8 11.4C5.8 14.8 8.6 17.6 12 17.6C15.4 17.6 18.2 14.8 18.2 11.4"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <Path
        d="M12 17.6V20.8M8.6 20.8H15.4"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function VoiceStopGlyph({
  size = 18,
  color = colors.surface,
}: {
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M9 7H15C16.1 7 17 7.9 17 9V15C17 16.1 16.1 17 15 17H9C7.9 17 7 16.1 7 15V9C7 7.9 7.9 7 9 7Z"
        fill={color}
      />
    </Svg>
  );
}

export function CloseGlyph({
  size = 20,
  color = colors.body,
}: {
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// Nút back chuẩn toàn app: vòng tròn trắng 44 + mũi tên 3D kawaii + bóng mềm.
export function BackButton({
  onPress,
  label = "Quay lại",
}: {
  onPress: () => void;
  label?: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      style={backStyles.btn}
      accessibilityLabel={label}
      accessibilityRole="button"
    >
      <ArtIcon name="back" size={28} />
    </TouchableOpacity>
  );
}

const backStyles = StyleSheet.create({
  btn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
});
