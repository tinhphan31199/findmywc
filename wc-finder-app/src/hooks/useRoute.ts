import { useQuery } from "@tanstack/react-query";
import { fetchRoute, type LatLng } from "../services/directions";

// Lộ trình từ GPS (origin) tới điểm được chọn (dest).
// Tự fetch khi cả 2 đầu có tọa độ, cache 5 phút theo cặp điểm.
export function useRoute(origin: LatLng | null, dest: LatLng | null) {
  return useQuery({
    queryKey: [
      "route",
      origin?.latitude,
      origin?.longitude,
      dest?.latitude,
      dest?.longitude,
    ],
    queryFn: () => {
      if (!origin || !dest) throw new Error("missing route endpoints");
      return fetchRoute(origin, dest);
    },
    enabled: origin != null && dest != null,
    staleTime: 5 * 60_000,
  });
}
