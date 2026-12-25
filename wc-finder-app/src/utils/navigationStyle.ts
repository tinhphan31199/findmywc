/** MapLibre scales line-dasharray by line width, so convert pixel lengths to width units. */
export type DashPatternPx = readonly [dashPx: number, gapPx: number];

export const DASHED_ROUTE_PATTERN_PX: DashPatternPx = [8, 18];

export function dashArrayForWidth(
  width: number,
  pattern: DashPatternPx | null,
): [number, number] | undefined {
  return pattern ? [pattern[0] / width, pattern[1] / width] : undefined;
}
