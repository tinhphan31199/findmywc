import type { Expression } from "@maplibre/maplibre-react-native";

/** MapLibre scales line-dasharray by line width, so convert pixel lengths to width units. */
export type DashPatternPx = readonly [dashPx: number, gapPx: number];

// Round caps extend each dash by width/2 per end. Keeping the dash length near
// zero turns every dash into a circle whose diameter matches the line width,
// while the gap stays in the same pixel cycle for every layer so casing and core
// dots remain concentric. 18px pitch - 11px casing leaves a 7px visible break.
export const DASHED_ROUTE_PATTERN_PX: DashPatternPx = [0.1, 17.9];

// MapLibre Native only accepts ["zoom"] at the top level of a paint property,
// so each width gets its own interpolate with identical stops and scale.
export function routeWidth(baseWidth: number): Expression {
  const scaled = (scale: number) => Math.round(baseWidth * scale * 100) / 100;
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    11, scaled(0.8),
    14.5, baseWidth,
    18, scaled(1.3),
  ];
}

export function dashArrayForWidth(
  width: number,
  pattern: DashPatternPx | null,
): [number, number] | undefined {
  return pattern ? [pattern[0] / width, pattern[1] / width] : undefined;
}
