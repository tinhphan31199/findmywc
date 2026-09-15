import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toiletApi } from "../services/toilets";
import { useMapStore } from "../stores/mapStore";

function useDebounced<T>(value: T, delayMs: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return v;
}

// Spec section 22: debounce 300-500ms on map move, query by map center.
export function useNearbyToilets() {
  const center = useMapStore((s) => s.center);
  const filters = useMapStore((s) => s.filters);
  const debounced = useDebounced(center, 400);

  const query = useQuery({
    queryKey: [
      "nearby",
      debounced?.latitude,
      debounced?.longitude,
      filters.radius,
      filters.free_only,
      filters.wheelchair,
      filters.gender,
      filters.open_now,
      filters.sort,
    ],
    queryFn: () =>
      toiletApi.nearby(debounced!.latitude, debounced!.longitude, filters),
    enabled: debounced !== null,
    staleTime: 30_000,
  });

  return query;
}
