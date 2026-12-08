// Flushy — "Kawaii 3D Clean Urban Adventure" (designspec.md).
// Hygiene palette: aqua teal primary, deep teal, soft aqua/mint/sky,
// white surfaces, navy text. Pastel orange/yellow/pink/purple = accents only.
//
// 60/30/10: 60% white + fresh canvas, 30% navy ink, 10% aqua teal CTA.
// Radius: toy-like highly rounded (card 20, sheet 28, pill 999).
// Shadows: soft + tinted teal, never pure gray/black.
//
// Fonts: Inter is bundled via @expo-google-fonts/inter and loaded in App.tsx.
// Dùng fontFamily Inter cho cả iOS lẫn Android để hai nền tảng render
// giống nhau — Android Roboto không phân biệt 500/600/800 nên chữ bị lệch
// nếu chỉ dùng fontWeight.
export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semiBold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extraBold: "Inter_800ExtraBold",
} as const;
export const colors = {
  // Brand — hygiene aqua teal (also aliased to legacy keys used across app).
  primary: "#19B8B0",
  primaryDark: "#087F83",
  primaryDeep: "#065F63",
  accent: "#19B8B0",
  accentSoft: "#DFF6F4",
  chip: "#DFF6F4",
  // Soft kawaii surfaces.
  aqua: "#BFEDEA",
  mint: "#BDEBD8",
  sky: "#9DDCF2",
  blush: "#FFD9E6",
  peach: "#FFE3C2",
  sunny: "#FFF1C4",
  lilac: "#E2D9FD",
  // Neutrals.
  // muted #5F7A93: đủ contrast ~4.6:1 trên nền trắng cho chữ nhỏ 12-13px
  // (mốc cũ #8AA0B8 chỉ ~3:1, fail WCAG). unknown giữ xám nhạt vì chỉ
  // dùng cho dot trạng thái + text 13px semibold trên nền pill.
  ink: "#263B55",
  body: "#4A6572",
  muted: "#5F7A93",
  line: "#D9ECEA",
  surface: "#FFFFFF",
  canvas: "#EFF8F7",
  // Highlights.
  star: "#FFB838",
  ok: "#1FBF8F",
  // Xanh teal đậm cho WC đang được focus (chọn từ kết quả AI / bản đồ).
  seaBlue: "#087F83",
  // Semantic map/status colors (spec section 17). Real state only, one per marker.
  open: "#1FBF8F",
  unknown: "#93A7BC",
  closed: "#FF7A7A",
  reported: "#FFB838",
  danger: "#FF7A7A",
  // Semantic tokens (thay mọi hardcode rải rác trong app).
  error: "#D64545",
  // #9C5208 thay #B25E09: đạt 4.5:1 trên amberBg/sunny (bản cũ chỉ 4.14:1).
  amber: "#9C5208",
  amberBg: "#FFF6E3",
  roseBg: "#FFE1E1",
  google: "#4285F4",
  // Nền/border phụ trợ lặp trong nhiều màn (input, chip, tile, banner).
  surfaceTint: "#F4FCFB",
  mintBg: "#DFF3E7",
  skySoft: "#DBF1FD",
  amberLine: "#FFE3A3",
  mapBg: "#D8EFF0",
  // Chữ đậm trên nền pastel tương ứng (ok/mint, star, berry, pink, sky).
  okDark: "#0E7A55",
  starDeep: "#E8A100",
  // #A63463 thay #C2437A: 4.9:1 trên blush (bản cũ 3.73:1, fail WCAG).
  berry: "#A63463",
  blushDeep: "#FF9EBB",
  pinkDeep: "#FF7A9E",
  skyDark: "#0369A1",
};

// Viền mờ lặp lại trên pill/chip/card nổi: thay rgba inline rải rác.
export const outline = {
  aqua20: "rgba(25,184,176,0.2)",
  aqua25: "rgba(25,184,176,0.25)",
  aqua30: "rgba(25,184,176,0.3)",
  aqua35: "rgba(25,184,176,0.35)",
  white65: "rgba(255,255,255,0.65)",
  white90: "rgba(255,255,255,0.9)",
  white95: "rgba(255,255,255,0.95)",
  danger40: "rgba(255,122,122,0.4)",
  danger45: "rgba(255,122,122,0.45)",
  danger50: "rgba(255,122,122,0.5)",
} as const;

// Scrim/bóng đổ tối teal (overlay, bóng elip dưới marker).
export const scrim = {
  deep15: "rgba(6,95,99,0.15)",
  deep18: "rgba(6,95,99,0.18)",
  deep20: "rgba(6,95,99,0.2)",
  ink45: "rgba(9,60,62,0.45)",
} as const;

export const radius = {
  card: 20,
  sheet: 28,
  input: 16,
  pill: 999,
};

// Type scale chuẩn: mỗi màn hình chỉ dùng tối đa 4 cỡ trong bảng này
// (12 body nhỏ / 14 body / 18 title / 22 display) + số liệu nổi bật.
// Weights: regular 400 body, bold 700 headings/CTA, extraBold 800 số nổi bật.
export const type = {
  caption: 12,
  body: 14,
  title: 18,
  display: 22,
} as const;

// Kawaii pastel map style: khử bão hòa Google Maps mặc định
// (spec cấm Google Maps-like) — đường trắng bo mềm, nước aqua nhạt,
// công viên mint, địa điểm pastel. Dùng cho mọi MapView qua prop
// customMapStyle.
export const kawaiiMapStyle: {
  elementType?: string;
  featureType?: string;
  stylers: { color?: string; visibility?: string }[];
}[] = [
  { elementType: "geometry", stylers: [{ color: "#EAF5F4" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#5F7A93" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#FFFFFF" }] },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#BFE3F2" }],
  },
  {
    featureType: "landscape.natural",
    elementType: "geometry",
    stylers: [{ color: "#DFF3E7" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#FFFFFF" }],
  },
  {
    featureType: "road.arterial",
    elementType: "geometry",
    stylers: [{ color: "#FFF6E3" }],
  },
  {
    featureType: "poi",
    elementType: "geometry",
    stylers: [{ color: "#DFF6F4" }],
  },
  // Ẩn POI business + nhãn transit: bớt cảm giác Google Maps,
  // chừa sân khấu cho các toy WC landmark của app.
  {
    featureType: "poi.business",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "transit",
    elementType: "labels",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "poi.park",
    elementType: "geometry",
    stylers: [{ color: "#BDEBD8" }],
  },
  {
    featureType: "transit",
    elementType: "geometry",
    stylers: [{ color: "#E2D9FD" }],
  },
];

// Soft tinted-teal shadow presets (8-point grid friendly).
// Dùng thay cho shadow xám thuần: shadowColor luôn ăn theo background.
export const shadow = {
  color: "#087F83",
  card: {
    shadowColor: "#087F83",
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  pop: {
    shadowColor: "#087F83",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
} as const;

// QUY ƯỚC BORDER CROSS-PLATFORM (iOS/Android):
// - Chỉ dùng borderWidth nguyên (1/2/3). Width lẻ như 1.5 rasterize khác
//   nhau giữa hai nền tảng.
// - Text nằm trong khung viền/nút pill luôn kèm:
//   includeFontPadding: false + textAlignVertical: "center" (+ lineHeight cho
//   text một dòng), vì Android mặc định chèn font padding trên/dưới khiến
//   khung cao hơn và chữ lệch so với iOS.
// - Khung bo góc + shadow: KHÔNG dùng overflow: "hidden" ở cha (cắt bóng
//   elevation trên Android); bo góc từng view con ở các cạnh ngoài thay vì
//   clip cha.

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

// Motion: thời lượng micro-interaction (ms) — đủ thấy "pop" nhưng không
// làm chậm thao tác. Mọi animation phải check useReducedMotion trước.
export const motion = {
  tab: 180,
  pop: 220,
  pulse: 420,
} as const;
