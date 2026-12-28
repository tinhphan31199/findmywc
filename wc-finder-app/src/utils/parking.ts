import type { ParkingKind, ParkingMode, ParkingSuggestion } from "../services/parking";

export function parkingKindLabel(kind: ParkingKind): string {
  if (kind === "motorbike") return "Xe máy";
  if (kind === "car") return "Ô tô";
  return "Xe máy & ô tô";
}

export function parkingDetailLabels(spot: ParkingSuggestion, mode: ParkingMode): string[] {
  const labels = [mode === "car" ? "Ô tô" : parkingKindLabel(spot.kind)];
  if (spot.fee === true) labels.push("Có phí");
  else if (spot.fee === false) labels.push("Miễn phí");
  if (spot.covered === true) labels.push("Có mái che");
  if (spot.capacity != null) labels.push(`${spot.capacity} chỗ`);
  return labels.slice(0, 3);
}
