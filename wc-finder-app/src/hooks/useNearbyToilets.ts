import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { toiletApi } from "../services/toilets";
import { useMapStore } from "../stores/mapStore";
import type { NearbyToilet } from "../types";

function useDebounced<T>(value: T, delayMs: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return v;
}

const FIRST_PAGE = 20;
const NEXT_PAGE = 10;

// Spec section 22: debounce 300-500ms on map move, query by map center.
// Phân trang: trang đầu 20, kéo xuống nối thêm mỗi lần 10.
export function useNearbyToilets() {
  const center = useMapStore((s) => s.center);
  const filters = useMapStore((s) => s.filters);
  const debounced = useDebounced(center, 400);

  const query = useInfiniteQuery({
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
    queryFn: ({ pageParam }) => {
      if (!debounced) throw new Error("missing map center");
      return toiletApi.nearby(
        debounced.latitude,
        debounced.longitude,
        filters,
        pageParam === 0 ? FIRST_PAGE : NEXT_PAGE,
        pageParam,
      );
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages, lastPageParam) => {
      const want = lastPageParam === 0 ? FIRST_PAGE : NEXT_PAGE;
      if (lastPage.items.length < want) return undefined;
      const loaded = allPages.reduce((n, p) => n + p.items.length, 0);
      if (loaded >= lastPage.total) return undefined;
      return lastPageParam + lastPage.items.length;
    },
    enabled: debounced !== null,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: (prev) => prev,
    retry: 2,
  });

  const items: NearbyToilet[] = useMemo(
    () => query.data?.pages.flatMap((p) => p.items) ?? [],
    [query.data],
  );
  const total = query.data?.pages[0]?.total ?? 0;

  return { ...query, items, total };
}
