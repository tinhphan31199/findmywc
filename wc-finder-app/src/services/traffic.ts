import { api } from "./api";
import { ensureToken } from "./session";
import type { LatLng } from "./directions";

export interface TrafficEta {
  /** Thời gian lái xe dự kiến theo giao thông hiện tại (giây). */
  etaSeconds: number;
  distanceMeters: number;
  /** true = Google trả duration_in_traffic (đã tính giao thông). */
  traffic: boolean;
}

interface EtaResponse {
  results: ({
    eta_seconds?: number;
    distance_meters?: number;
    traffic?: boolean;
  } | null)[];
}

// ETA của Google (proxy server, tối đa 12 đích/lần). Server cũ chưa deploy
// endpoint /route/eta hoặc key chưa bật Distance Matrix -> trả null; app giữ
// thứ tự theo khoảng cách và không hiện ETA.
export async function fetchTrafficEtas(
  origin: LatLng,
  dests: LatLng[],
): Promise<(TrafficEta | null)[] | null> {
  if (!dests.length) return [];
  try {
    const q = dests
      .map((d) => `${d.latitude.toFixed(6)},${d.longitude.toFixed(6)}`)
      .join(";");
    await ensureToken().catch(() => null);
    const res = await api.get<EtaResponse>(
      `/route/eta?origin_lat=${origin.latitude.toFixed(6)}&origin_lng=${origin.longitude.toFixed(6)}&dests=${q}`,
      true,
    );
    return res.results.map((r) =>
      r && r.eta_seconds != null
        ? {
            etaSeconds: r.eta_seconds,
            distanceMeters: r.distance_meters ?? 0,
            traffic: !!r.traffic,
          }
        : null,
    );
  } catch {
    return null;
  }
}

export type TrafficLevel = "smooth" | "slow" | "jam";

export interface RouteTrafficLeg {
  level: TrafficLevel | null;
  etaSeconds: number | null;
  distanceMeters: number | null;
}

interface TrafficLegsResponse {
  legs: ({
    ratio?: number | null;
    level?: string | null;
    eta_seconds?: number | null;
    distance_meters?: number | null;
  } | null)[];
}

// Màu giao thông từng khúc dọc tuyến: server gọi Google Directions với các
// mốc chia khúc, trả level theo tỷ lệ duration_in_traffic/duration mỗi leg.
// Lỗi/thiếu endpoint -> null, app vẽ tuyến 1 màu như cũ.
export async function fetchRouteTraffic(
  anchors: LatLng[],
): Promise<RouteTrafficLeg[] | null> {
  if (anchors.length < 2) return null;
  try {
    const q = anchors
      .map((p) => `${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`)
      .join(";");
    await ensureToken().catch(() => null);
    const res = await api.get<TrafficLegsResponse>(`/route/traffic?points=${q}`, true);
    return res.legs.map((l) => {
      const lv = l?.level;
      return {
        level: lv === "smooth" || lv === "slow" || lv === "jam" ? lv : null,
        etaSeconds: l?.eta_seconds ?? null,
        distanceMeters: l?.distance_meters ?? null,
      };
    });
  } catch {
    return null;
  }
}
