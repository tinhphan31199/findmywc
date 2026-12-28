import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchEtas } from "../services/eta";
import type { LatLng } from "../services/directions";
import { useConnectivity } from "../stores/connectivity";
import type { NearbyToilet } from "../types";

const MAX_CANDIDATES = 12;

export interface EtaEstimateEntry {
  etaSeconds: number;
  distanceMeters: number;
}

// ETA lái xe ước tính cho ~12 WC gần nhất (theo khoảng cách) + WC đang chọn.
// Dùng để xếp hạng "WC gần bạn" theo thời gian di chuyển thay vì chỉ khoảng
// cách. Server lỗi/thiếu key -> data null -> map rỗng.
export function useEtaEstimates(
  origin: LatLng | null,
  toilets: NearbyToilet[],
  selectedId?: string,
): Record<string, EtaEstimateEntry> {
  const online = useConnectivity((s) => s.online);
  const candidates = useMemo(() => {
    const top = toilets.slice(0, MAX_CANDIDATES);
    const picked =
      selectedId && !top.some((t) => t.id === selectedId)
        ? toilets.find((t) => t.id === selectedId)
        : undefined;
    // Sắp xếp theo id: GPS rung làm đổi thứ tự top-12 vẫn giữ nguyên tập +
    // thứ tự -> queryKey/coords không đổi, không refetch /route/eta liên tục.
    return [...(picked ? [...top, picked] : top)].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
  }, [toilets, selectedId]);

  // Làm tròn origin ~100m trong key để GPS rung nhẹ không refetch liên tục.
  const oLat = origin ? origin.latitude.toFixed(3) : null;
  const oLng = origin ? origin.longitude.toFixed(3) : null;
  const ids = candidates.map((t) => t.id).join(",");

  const query = useQuery({
    queryKey: ["etaEstimates", oLat, oLng, ids],
    queryFn: () =>
      fetchEtas(
        origin as LatLng,
        candidates.map((t) => ({
          latitude: t.latitude,
          longitude: t.longitude,
        })),
      ),
    enabled: online && origin != null && candidates.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  return useMemo(() => {
    const map: Record<string, EtaEstimateEntry> = {};
    if (query.data) {
      query.data.forEach((r, i) => {
        if (r && candidates[i]) {
          map[candidates[i].id] = {
            etaSeconds: r.etaSeconds,
            distanceMeters: r.distanceMeters,
          };
        }
      });
    }
    return map;
  }, [query.data, candidates]);
}
