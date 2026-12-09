import { useQuery } from "@tanstack/react-query";
import { fetchRoute, type LatLng, type RouteMode } from "../services/directions";

// Lộ trình từ GPS (origin) tới điểm được chọn (dest) theo phương tiện.
// Tự fetch khi cả 2 đầu có tọa độ, cache 5 phút theo ( mode + cặp điểm).
export function useRoute(
  origin: LatLng | null,
  dest: LatLng | null,
  mode: RouteMode = "foot",
) {
  return useQuery({
    queryKey: [
      "route",
      mode,
      origin?.latitude,
      origin?.longitude,
      dest?.latitude,
      dest?.longitude,
    ],
    queryFn: () => {
      if (!origin || !dest) throw new Error("missing route endpoints");
      return fetchRoute(origin, dest, mode);
    },
    enabled: origin != null && dest != null,
    staleTime: 5 * 60_000,
  });
}
