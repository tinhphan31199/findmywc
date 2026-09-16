// WC Finder pen palette. Primary blue #2878F6, ink #17233C, muted #7D8AA5,
// canvas #F5F8FC. Buttons are full-pill, cards radius 12-16, inputs 12.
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
  // Brand (also aliased to legacy accent keys used across the app).
  primary: "#2878f6",
  primaryDark: "#1e63ce",
  accent: "#2878f6",
  accentDark: "#2878f6",
  accentSoft: "#eaf2ff",
  chip: "#eaf2ff",
  // Neutrals.
  ink: "#17233c",
  body: "#3d4b63",
  muted: "#7d8aa5",
  line: "#e6ecf4",
  surface: "#ffffff",
  canvas: "#f5f8fc",
  // Highlights.
  star: "#ffb838",
  ok: "#25b879",
  // Xanh biển cho WC đang được focus (chọn từ kết quả AI / bản đồ).
  seaBlue: "#0284c7",
  // Semantic map/status colors (spec section 17). Real state only, one per marker.
  open: "#25b879",
  unknown: "#7d8aa5",
  closed: "#f06464",
  reported: "#ffb838",
  danger: "#f06464",
};

export const radius = {
  card: 16,
  sheet: 20,
  input: 12,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};
