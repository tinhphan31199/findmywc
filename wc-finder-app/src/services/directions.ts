export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Phương tiện di chuyển — mỗi mode tính lộ trình bằng profile OSRM riêng. */
export type RouteMode = "foot" | "bike" | "car";

export interface RouteResult {
  /** Danh sách điểm vẽ Polyline (đã map sang {latitude, longitude}). */
  coords: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  /** true = OSRM lỗi, đang dùng đường thẳng tạm. */
  fallback: boolean;
}

// OSRM public FOSSGIS: miễn phí, không cần API key, có profile thật cho cả
// đi bộ / xe đạp / ô tô (router.project-osrm.org chỉ chạy profile xe hơi —
// "foot" bị bỏ qua nên thời gian đi bộ hiển thị sai, VD 1.9km ra "3 phút").
const ROUTE_BASE: Record<RouteMode, string> = {
  foot: "https://routing.openstreetmap.de/routed-foot/route/v1/foot/",
  bike: "https://routing.openstreetmap.de/routed-bike/route/v1/bike/",
  car: "https://routing.openstreetmap.de/routed-car/route/v1/driving/",
};

export async function fetchRoute(
  origin: LatLng,
  dest: LatLng,
  mode: RouteMode = "foot",
): Promise<RouteResult> {
  const straight: RouteResult = {
    coords: [origin, dest],
    distanceMeters: 0,
    durationSeconds: 0,
    fallback: true,
  };
  // OSRM không có timeout sẽ treo spinner/polyline mãi khi mạng chậm:
  // quá 8s thì bỏ, vẽ đường thẳng để map phản hồi ngay.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const url =
      ROUTE_BASE[mode] +
      `${origin.longitude},${origin.latitude};` +
      `${dest.longitude},${dest.latitude}` +
      `?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return straight;
    const json = await res.json();
    const r = json?.routes?.[0];
    const line = r?.geometry?.coordinates;
    if (!Array.isArray(line) || line.length < 2) return straight;
    return {
      coords: line.map(([lng, lat]: [number, number]) => ({
        latitude: lat,
        longitude: lng,
      })),
      distanceMeters: r.distance ?? 0,
      durationSeconds: r.duration ?? 0,
      fallback: false,
    };
  } catch {
    // Mất mạng / timeout / OSRM chặn -> vẽ đường thẳng để map vẫn có phản hồi.
    return straight;
  } finally {
    clearTimeout(timer);
  }
}
