import type {
  CameraRef,
  CameraStop,
  RegionPayload,
} from "@maplibre/maplibre-react-native";
import type { Feature, FeatureCollection, LineString, Point } from "geojson";
import {
  trafficLevelColor,
  type ColoredRouteChunk,
} from "../hooks/useRouteTraffic";

// Zoom MapLibre ≈ zoom Google Maps - 1 (cùng khung nhìn với DELTA 0.012).
export const HOME_ZOOM = 15.5;
export const MAP_RECENTER_ZOOM = 14;
export const MAP_DETAIL_ZOOM = 14;
export const MAP_AREA_ZOOM = 13;
export const MAP_FOCUS_ZOOM = 15;
export const MIN_MAP_ZOOM = 9;
export const MAX_MAP_ZOOM = 19;
export const DEFAULT_LATITUDE_DELTA = 0.012;

export type GeoCoord = { latitude: number; longitude: number };
export type MapRegion = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
  zoomLevel: number;
};

// Nếu key rỗng hoặc còn là placeholder trong .env.example -> coi như chưa cấu hình
// để hiện hướng dẫn thay vì bản đồ trắng.
function readMaptilesKey(): string | null {
  const raw = (process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY ?? "").trim();
  if (
    !raw ||
    raw.startsWith("$") ||
    raw.includes("...") ||
    /^(your|replace|change|example)/i.test(raw)
  ) {
    return null;
  }
  return raw;
}

const maptilesKey = readMaptilesKey();

export const GOONG_MAP_STYLE_URL: string | null = maptilesKey
  ? `https://tiles.goong.io/assets/goong_map_web.json?api_key=${encodeURIComponent(maptilesKey)}`
  : null;

export function regionFromFeature(
  feature: Feature<Point, RegionPayload>,
): MapRegion {
  const [longitude, latitude] = feature.geometry.coordinates;
  const bounds = feature.properties?.visibleBounds;
  let latitudeDelta = DEFAULT_LATITUDE_DELTA;
  let longitudeDelta = DEFAULT_LATITUDE_DELTA;
  if (Array.isArray(bounds) && bounds.length >= 2) {
    const [a, b] = bounds;
    // Thứ tự [ne, sw] khác nhau giữa iOS/Android -> lấy trị tuyệt đối.
    const dLat = Math.abs(a[1] - b[1]);
    const dLng = Math.abs(a[0] - b[0]);
    if (Number.isFinite(dLat) && dLat > 0) latitudeDelta = dLat;
    if (Number.isFinite(dLng) && dLng > 0) longitudeDelta = dLng;
  }
  return {
    latitude,
    longitude,
    latitudeDelta,
    longitudeDelta,
    zoomLevel: feature.properties?.zoomLevel ?? HOME_ZOOM,
  };
}

function toLngLat(coords: readonly GeoCoord[]): number[][] {
  return coords.map(({ longitude, latitude }) => [longitude, latitude]);
}

export function easeMapCamera(
  camera: CameraRef | null | undefined,
  stop: CameraStop,
): void {
  camera?.setCamera({ ...stop, animationMode: "easeTo" });
}

export function lineFeature(
  coords: readonly GeoCoord[],
): Feature<LineString> {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "LineString",
      coordinates: toLngLat(coords),
    },
  };
}

export function trafficFeatureCollection(
  chunks: readonly ColoredRouteChunk[],
): FeatureCollection<LineString, { color: string }> {
  return {
    type: "FeatureCollection",
    features: chunks.map((chunk) => ({
      type: "Feature",
      properties: { color: trafficLevelColor(chunk.level) },
      geometry: {
        type: "LineString",
        coordinates: toLngLat(chunk.coords),
      },
    })),
  };
}

export function fitMapCamera(
  camera: CameraRef | null | undefined,
  coords: readonly GeoCoord[],
  padding: [number, number, number, number] | [number, number],
  animationDuration = 500,
): boolean {
  if (!camera || coords.length < 2) return false;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const c of coords) {
    if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) {
      return false;
    }
    if (c.latitude < minLat) minLat = c.latitude;
    if (c.latitude > maxLat) maxLat = c.latitude;
    if (c.longitude < minLng) minLng = c.longitude;
    if (c.longitude > maxLng) maxLng = c.longitude;
  }
  if (Math.abs(maxLng - minLng) < 1e-7 && Math.abs(maxLat - minLat) < 1e-7) {
    const p = padding.length === 4 ? padding : [padding[0], padding[1], padding[0], padding[1]];
    camera.setCamera({
      centerCoordinate: [maxLng, maxLat],
      zoomLevel: MAP_DETAIL_ZOOM,
      padding: {
        paddingTop: p[0],
        paddingRight: p[1],
        paddingBottom: p[2],
        paddingLeft: p[3],
      },
      animationDuration,
      animationMode: "easeTo",
    });
    return true;
  }
  camera.fitBounds([maxLng, maxLat], [minLng, minLat], [...padding], animationDuration);
  return true;
}
