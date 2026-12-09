import type { ComponentType } from "react";
import { colors } from "../theme";
import type { PlaceKind } from "../utils/placeIcon";
import { PlaceGlyph, ToiletGlyph } from "./icons";
import ToiletFile from "../../assets/markers/toilet.svg";
import StoreFile from "../../assets/markers/store.svg";
import CartFile from "../../assets/markers/cart.svg";
import MallFile from "../../assets/markers/mall.svg";
import DeptFile from "../../assets/markers/dept.svg";
import GasFile from "../../assets/markers/gas.svg";

type SvgComp = ComponentType<{
  width?: number;
  height?: number;
  color?: string;
}>;

// Metro chưa restart sau khi thêm transformer thì import .svg ra number
// (asset id) thay vì component -> crash "Element type is invalid".
// Fallback về glyph View cũ để không bao giờ crash; Metro mới thì dùng SVG.
function usable(file: unknown): SvgComp | null {
  return typeof file === "function" ? (file as SvgComp) : null;
}

// Art marker bằng file SVG thật (assets/markers/*.svg): nét crisp mọi
// mật độ điểm ảnh, đo kích thước chính xác (width/height cố định) nên
// Android snapshot bitmap không lệch như View absolute thập phân.
// - color: màu nét + chi tiết chính (currentColor trong file svg).
//   Mặc định deep teal; pin focus nền teal thì truyền colors.surface.
export function MarkerGlyph({
  kind,
  size = 24,
  color = colors.primaryDark,
}: {
  kind: PlaceKind;
  size?: number;
  color?: string;
}) {
  const props = { width: size, height: size, color };
  const files: Record<string, unknown> = {
    CONVENIENCE_STORE: StoreFile,
    SUPERMARKET: CartFile,
    MALL: MallFile,
    DEPARTMENT_STORE: DeptFile,
    GAS_STATION: GasFile,
    PRIVATE: ToiletFile,
    PUBLIC: ToiletFile,
  };
  const C = usable(files[kind ?? "PUBLIC"] ?? ToiletFile);
  if (!C) return <PlaceGlyph kind={kind} size={size} color={color} />;
  return <C {...props} />;
}

// Icon toilet SVG dùng ngoài marker (loading tile, sheet header...).
export function ToiletArt({
  size = 24,
  color = colors.primaryDark,
}: {
  size?: number;
  color?: string;
}) {
  const C = usable(ToiletFile);
  if (!C) return <ToiletGlyph size={size} color={color} />;
  return <C width={size} height={size} color={color} />;
}
