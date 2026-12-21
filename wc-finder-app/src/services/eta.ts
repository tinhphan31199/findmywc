import { api } from "./api";
import { ensureToken } from "./session";
import type { LatLng } from "./directions";

export interface EtaEstimate {
  /** Thời gian lái xe ước tính (giây) — Goong không có giao thông thời gian thực. */
  etaSeconds: number;
  distanceMeters: number;
}

interface EtaResponse {
  results: ({
    eta_seconds?: number;
    distance_meters?: number;
  } | null)[];
}

// ETA lái xe ước tính theo điều kiện thường (server gọi Goong Distance Matrix,
// tối đa 12 đích/lần). Server lỗi/thiếu key -> trả null; app giữ thứ tự theo
// khoảng cách và không hiện ETA.
export async function fetchEtas(
  origin: LatLng,
  dests: LatLng[],
): Promise<(EtaEstimate | null)[] | null> {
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
          }
        : null,
    );
  } catch {
    return null;
  }
}
