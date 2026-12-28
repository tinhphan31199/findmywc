import { api } from "./api";
import type { LatLng } from "./directions";
import { ensureToken } from "./session";

export type ParkingMode = "motorbike" | "car";
export type ParkingKind = "motorbike" | "car" | "mixed";

export interface ParkingSuggestion {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  kind: ParkingKind;
  fee: boolean | null;
  covered: boolean | null;
  capacity: number | null;
}

interface ParkingResponse {
  items?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

function isValidPoint(latitude: unknown, longitude: unknown): boolean {
  return (
    typeof latitude === "number" && typeof longitude === "number" &&
    Number.isFinite(latitude) && Number.isFinite(longitude) &&
    latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180
  );
}

function parseSuggestion(value: unknown): ParkingSuggestion | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (
    !id || !name ||
    !isValidPoint(value.latitude, value.longitude) ||
    typeof value.distanceMeters !== "number" || !Number.isFinite(value.distanceMeters) || value.distanceMeters < 0 ||
    (value.kind !== "motorbike" && value.kind !== "car" && value.kind !== "mixed")
  ) return null;
  const address = typeof value.address === "string" && value.address.trim() ? value.address.trim() : null;
  const capacity = typeof value.capacity === "number" && Number.isInteger(value.capacity) && value.capacity > 0
    ? value.capacity
    : null;
  return {
    id,
    name,
    address,
    latitude: value.latitude as number,
    longitude: value.longitude as number,
    distanceMeters: value.distanceMeters,
    kind: value.kind,
    fee: typeof value.fee === "boolean" ? value.fee : null,
    covered: typeof value.covered === "boolean" ? value.covered : null,
    capacity,
  };
}

export async function fetchNearbyParking(
  destination: LatLng,
  mode: ParkingMode,
  radiusMeters = 500,
): Promise<ParkingSuggestion[]> {
  const params = new URLSearchParams({
    lat: destination.latitude.toFixed(6),
    lng: destination.longitude.toFixed(6),
    mode,
    radius_m: String(radiusMeters),
  });
  await ensureToken().catch(() => null);
  // Backend tra bảng parkings (chỉ bản ghi ACTIVE), lọc theo vị trí WC + phương tiện.
  const res = await api.get<ParkingResponse>(
    `/route/parking?${params.toString()}`,
    true,
    8000,
  );
  if (!res || !Array.isArray(res.items)) return [];
  const items: ParkingSuggestion[] = [];
  for (const item of res.items) {
    const parsed = parseSuggestion(item);
    if (parsed) items.push(parsed);
  }
  return items;
}
