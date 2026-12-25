import { api } from "./api";
import { ensureToken } from "./session";

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Phương tiện di chuyển — mỗi mode tính lộ trình bằng profile OSRM riêng. */
export type RouteMode = "foot" | "motorbike" | "car";

export interface RouteStep {
  name: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuver: {
    type: string;
    modifier?: string;
    exit?: number;
    location: LatLng;
  };
}

export interface RouteResult {
  steps: RouteStep[];
  /** Danh sách điểm vẽ Polyline (đã map sang {latitude, longitude}). */
  coords: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  /** true = backend/OSRM lỗi, đang dùng đường thẳng tạm. */
  fallback: boolean;
}

interface DirectionsResponse {
  steps?: unknown;
  coords?: unknown;
  distanceMeters?: unknown;
  durationSeconds?: unknown;
}

function parsePoint(value: unknown): LatLng | null {
  if (!value || typeof value !== "object") return null;
  const { latitude, longitude } = value as Record<string, unknown>;
  if (
    typeof latitude !== "number" || typeof longitude !== "number" ||
    !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
    latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180
  ) return null;
  return { latitude, longitude };
}

function isNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseStep(value: unknown): RouteStep | null {
  if (!value || typeof value !== "object") return null;
  const step = value as Record<string, unknown>;
  const maneuver = step.maneuver;
  if (!maneuver || typeof maneuver !== "object") return null;
  const action = maneuver as Record<string, unknown>;
  const location = parsePoint(action.location);
  if (
    typeof action.type !== "string" || !action.type || !location ||
    !isNonNegative(step.distanceMeters) || !isNonNegative(step.durationSeconds)
  ) return null;
  const parsed: RouteStep = {
    name: typeof step.name === "string" ? step.name : "",
    distanceMeters: step.distanceMeters,
    durationSeconds: step.durationSeconds,
    maneuver: { type: action.type, location },
  };
  if (typeof action.modifier === "string") parsed.maneuver.modifier = action.modifier;
  if (Number.isInteger(action.exit) && (action.exit as number) > 0) {
    parsed.maneuver.exit = action.exit as number;
  }
  return parsed;
}

function parseRoute(value: DirectionsResponse): RouteResult | null {
  if (!Array.isArray(value.coords) || value.coords.length < 2) return null;
  const coords: LatLng[] = [];
  for (const item of value.coords) {
    const point = parsePoint(item);
    if (!point) return null;
    coords.push(point);
  }
  const steps = (Array.isArray(value.steps) ? value.steps : []).flatMap((step) => {
    const parsed = parseStep(step);
    return parsed ? [parsed] : [];
  });
  if (!isNonNegative(value.distanceMeters) || !isNonNegative(value.durationSeconds)) return null;
  return {
    steps,
    coords,
    distanceMeters: value.distanceMeters,
    durationSeconds: value.durationSeconds,
    fallback: false,
  };
}

export async function fetchRoute(
  origin: LatLng,
  dest: LatLng,
  mode: RouteMode = "foot",
): Promise<RouteResult> {
  const straight: RouteResult = {
    steps: [],
    coords: [origin, dest],
    distanceMeters: 0,
    durationSeconds: 0,
    fallback: true,
  };
  // Backend proxy OSRM và cache Redis theo cặp điểm + phương tiện. Quá 8s
  // thì bỏ để vẽ đường thẳng, map vẫn phản hồi ngay khi mạng chậm.
  const params = new URLSearchParams({
    origin_lat: origin.latitude.toFixed(6),
    origin_lng: origin.longitude.toFixed(6),
    dest_lat: dest.latitude.toFixed(6),
    dest_lng: dest.longitude.toFixed(6),
    mode,
  });
  try {
    await ensureToken().catch(() => null);
    const res = await api.get<DirectionsResponse>(
      `/route/directions?${params.toString()}`,
      true,
      8000,
    );
    return parseRoute(res) ?? straight;
  } catch {
    // Mất mạng / timeout / backend lỗi -> vẽ đường thẳng để map vẫn có phản hồi.
    return straight;
  }
}
