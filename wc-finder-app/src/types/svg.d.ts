// Import file .svg (qua react-native-svg-transformer) ra component,
// nhận width/height/color như mọi Svg (currentColor = prop color).
// (Không import top-level để file này giữ dạng ambient declaration.)
declare module "*.svg" {
  import type { FC } from "react";
  import type { SvgProps } from "react-native-svg";
  const content: FC<SvgProps & { width?: number; height?: number }>;
  export default content;
}
