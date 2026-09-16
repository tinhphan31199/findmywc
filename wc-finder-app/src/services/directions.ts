export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface RouteResult {
  /** Danh sách điểm vẽ Polyline (đã map sang {latitude, longitude}). */
  coords: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  /** true = OSRM lỗi, đang dùng đường thẳng tạm. */
  fallback: boolean;
}

// OSRM public demo server: miễn phí, không cần API key.
// Profile "foot" = đường đi bộ, phù hợp tìm WC gần.
export async function fetchRoute(
  origin: LatLng,
  dest: LatLng,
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
      `https://router.project-osrm.org/route/v1/foot/` +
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
