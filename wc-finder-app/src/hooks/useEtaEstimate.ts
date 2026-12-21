import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchEtas } from "../services/eta";
import type { LatLng } from "../services/directions";

export interface EtaEstimateValue {
  etaSeconds: number;
  distanceMeters: number;
}

// ETA lái xe ước tính cho 1 điểm đến (màn Chỉ đường, chế độ Ô tô).
// null = chưa có dữ liệu -> màn hình fallback về thời gian tuyến OSRM.
export function useEtaEstimate(
  origin: LatLng | null | undefined,
  dest: LatLng | null | undefined,
): EtaEstimateValue | null {
  const oLat = origin ? origin.latitude.toFixed(3) : null;
  const oLng = origin ? origin.longitude.toFixed(3) : null;
  const dLat = dest ? dest.latitude.toFixed(5) : null;
  const dLng = dest ? dest.longitude.toFixed(5) : null;

  const query = useQuery({
    queryKey: ["etaEstimate", oLat, oLng, dLat, dLng],
    queryFn: () => fetchEtas(origin as LatLng, [dest as LatLng]),
    enabled: origin != null && dest != null,
    staleTime: 60_000,
    retry: false,
  });

  return useMemo(() => {
    const first = query.data?.[0];
    return first
      ? { etaSeconds: first.etaSeconds, distanceMeters: first.distanceMeters }
      : null;
  }, [query.data]);
}
