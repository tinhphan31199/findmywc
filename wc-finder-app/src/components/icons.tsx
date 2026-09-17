import { View } from "react-native";
import { colors } from "../theme";
import type { PlaceKind } from "../utils/placeIcon";

// Bộ icon Kawaii vẽ bằng View thuần (không cần react-native-svg):
// nét bo tròn chunky 2px + mặt cười/má hồng, đồng bộ với marker toy blocks.
// Vẽ thuần View nên iOS/Android render giống hệt nhau (emoji thì không).
//
// Props:
// - size: cạnh khung vuông (mọi tọa độ scale theo size/24).
// - color: màu nét + mắt (mặc định deep teal; focus pin trên nền teal
//   thì truyền "#FFFFFF").
// - fill: màu thân đồ vật (mặc định trắng; nền teal thì "transparent").
export interface GlyphProps {
  size?: number;
  color?: string;
  fill?: string;
}

const BLUSH = "#FF9EBB";
const SKY = "#9DDCF2";
const AQUA = "#BFEDEA";
const MINT = "#BDEBD8";
const PEACH = "#FFE3C2";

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
export function ToiletGlyph({ size = 24, color = colors.primaryDark, fill = "#FFFFFF" }: GlyphProps) {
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
export function StoreGlyph({ size = 24, color = colors.primaryDark, fill = "#FFFFFF" }: GlyphProps) {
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
export function CartGlyph({ size = 24, color = colors.primaryDark, fill = "#FFFFFF" }: GlyphProps) {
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
export function MallGlyph({ size = 24, color = colors.primaryDark, fill = "#FFFFFF" }: GlyphProps) {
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
export function DeptGlyph({ size = 24, color = colors.primaryDark, fill = "#FFFFFF" }: GlyphProps) {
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

// Mapper: loại điểm (OSM shop sync) -> glyph Kawaii tương ứng.
// Cùng key với getPlaceIcon để hai hệ không bao giờ lệch nhau.
export function PlaceGlyph({
  kind,
  size = 24,
  color = colors.primaryDark,
  fill = "#FFFFFF",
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
    case "PRIVATE":
    case "PUBLIC":
    default:
      return <ToiletGlyph size={size} color={color} fill={fill} />;
  }
}
