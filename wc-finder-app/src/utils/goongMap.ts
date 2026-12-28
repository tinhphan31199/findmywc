import type {
  CameraRef,
  CameraStop,
  RegionPayload,
} from "@maplibre/maplibre-react-native";
import type { Feature, LineString, Point } from "geojson";

// Zoom MapLibre ≈ zoom bản đồ web - 1 (cùng khung nhìn với DELTA 0.012).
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

export type GoongMapStyle = {
  layers: unknown[];
  [key: string]: unknown;
};

function isGoongPoiLayer(layer: unknown): boolean {
  if (!layer || typeof layer !== "object") return false;
  const id = (layer as { id?: unknown }).id;
  return typeof id === "string" && id.startsWith("poi-");
}

export function stripGoongPoiLayers(style: GoongMapStyle): GoongMapStyle {
  return {
    ...style,
    layers: style.layers.filter((layer) => !isGoongPoiLayer(layer)),
  };
}

function isGoongMapStyle(value: unknown): value is GoongMapStyle {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Array.isArray((value as { layers?: unknown }).layers)
  );
}

let cachedGoongMapStyle: GoongMapStyle | null = null;
let goongMapStyleRequest: Promise<GoongMapStyle> | null = null;

export function getCachedGoongMapStyle(): GoongMapStyle | null {
  return cachedGoongMapStyle;
}

export function loadGoongMapStyle(): Promise<GoongMapStyle> {
  if (cachedGoongMapStyle) return Promise.resolve(cachedGoongMapStyle);
  if (!GOONG_MAP_STYLE_URL) {
    return Promise.reject(new Error("Goong map style is not configured"));
  }
  if (!goongMapStyleRequest) {
    goongMapStyleRequest = fetch(GOONG_MAP_STYLE_URL)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Goong map style HTTP ${response.status}`);
        }
        return response.json() as Promise<unknown>;
      })
      .then((data) => {
        if (!isGoongMapStyle(data)) {
          throw new Error("Goong map style is invalid");
        }
        cachedGoongMapStyle = stripGoongPoiLayers(data);
        return cachedGoongMapStyle;
      })
      .catch((error) => {
        goongMapStyleRequest = null;
        throw error;
      });
  }
  return goongMapStyleRequest;
}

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

// MLRN v10 + Fabric (new arch): setCamera() đẩy stop qua setNativeProps;
// Fabric giữ lại trong nativeProps_DEPRECATED và gửi lại stop cũ mỗi khi map
// host re-render, kéo camera về vị trí cũ đè lên pinch/kéo tay của user
// (maplibre-react-native#950, chỉ hết hẳn từ v11 / PR #861). Ghi đè stop
// bằng lệnh rỗng (moveTo 0ms, không toạ độ) — native bỏ qua vì camera không
// đổi — sau khi animation xong, lúc camera dừng (onRegionDidChange) hoặc
// ngay khi user bắt đầu vuốt.
const EMPTY_CAMERA_STOP: CameraStop = {
  animationMode: "moveTo",
  animationDuration: 0,
};
// CameraStop phía native mặc định 2000ms khi stop không truyền animationDuration.
const DEFAULT_NATIVE_STOP_MS = 2000;
const STOP_RESET_BUFFER_MS = 250;
const stopResetTimers = new WeakMap<CameraRef, ReturnType<typeof setTimeout>>();
const animationUntil = new WeakMap<CameraRef, number>();

export function clearNativeCameraStop(
  camera: CameraRef | null | undefined,
): void {
  camera?.setCamera(EMPTY_CAMERA_STOP);
}

// Gọi từ onRegionDidChange (camera vừa dừng do gesture hoặc animation): xoá
// stop native ngay, trước khi state update của region change kích hoạt
// re-render replay stop cũ. Bỏ qua nếu camera vừa được lập trình di chuyển
// trong animation window — lúc đó timer/gesture end sẽ xoá.
export function clearNativeCameraStopOnRegionChange(
  camera: CameraRef | null | undefined,
  isUserInteraction: boolean,
): void {
  if (!camera) return;
  if (!isUserInteraction && Date.now() < (animationUntil.get(camera) ?? 0)) {
    return;
  }
  clearNativeCameraStop(camera);
}

function scheduleNativeCameraStopReset(
  camera: CameraRef | null | undefined,
  animationMs: number,
): void {
  if (!camera) return;
  const delay = animationMs + STOP_RESET_BUFFER_MS;
  animationUntil.set(camera, Date.now() + delay);
  const pending = stopResetTimers.get(camera);
  if (pending) clearTimeout(pending);
  const timer = setTimeout(() => {
    stopResetTimers.delete(camera);
    camera.setCamera(EMPTY_CAMERA_STOP);
  }, delay);
  stopResetTimers.set(camera, timer);
}

export function easeMapCamera(
  camera: CameraRef | null | undefined,
  stop: CameraStop,
): void {
  camera?.setCamera({ ...stop, animationMode: "easeTo" });
  scheduleNativeCameraStopReset(
    camera,
    stop.animationDuration ?? DEFAULT_NATIVE_STOP_MS,
  );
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
    scheduleNativeCameraStopReset(camera, animationDuration);
    return true;
  }
  camera.fitBounds([maxLng, maxLat], [minLng, minLat], [...padding], animationDuration);
  scheduleNativeCameraStopReset(camera, animationDuration);
  return true;
}
