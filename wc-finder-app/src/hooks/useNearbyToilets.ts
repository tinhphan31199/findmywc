import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { toiletApi } from "../services/toilets";
import { useMapStore } from "../stores/mapStore";
import { distanceMeters } from "../utils/distance";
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
// q: từ khoá tìm kiếm text — BE xử lý (Elasticsearch, fallback ILIKE).
export function useNearbyToilets(q?: string) {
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
      filters.toilet_type,
      filters.sort,
      q ?? null,
    ],
    queryFn: ({ pageParam }) => {
      if (!debounced) throw new Error("missing map center");
      return toiletApi.nearby(
        debounced.latitude,
        debounced.longitude,
        filters,
        pageParam === 0 ? FIRST_PAGE : NEXT_PAGE,
        pageParam,
        q,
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
  });

  // Khoảng cách/thời gian đi bộ hiển thị luôn tính từ vị trí GPS của
  // người dùng (không phải tâm bản đồ) — kéo map không làm số này đổi.
  // Backend trả distance theo điểm truy vấn (map center) nên override
  // lại, đồng thời sắp xếp lại để "WC gần bạn" đúng thứ tự gần -> xa.
  const userLocation = useMapStore((s) => s.userLocation);
  // Chỉ đổi gốc tính khoảng cách khi GPS dịch >=120m: GPS rung 75m không
  // làm đổi thứ tự/remount marker hàng loạt, số km vẫn đủ chính xác.
  const [distOrigin, setDistOrigin] = useState(userLocation);
  useEffect(() => {
    if (!userLocation) {
      setDistOrigin(null);
      return;
    }
    setDistOrigin((prev) =>
      !prev || distanceMeters(prev, userLocation) >= 120 ? userLocation : prev,
    );
  }, [userLocation]);
  const items: NearbyToilet[] = useMemo(() => {
    const raw = query.data?.pages.flatMap((p) => p.items) ?? [];
    if (!distOrigin) return raw;
    return raw
      .map((t) => {
        const d = distanceMeters(distOrigin, {
          latitude: t.latitude,
          longitude: t.longitude,
        });
        return {
          ...t,
          distance_meters: d,
          walking_minutes: Math.round((d / 80) * 10) / 10,
        };
      })
      .sort((a, b) => a.distance_meters - b.distance_meters);
  }, [query.data, distOrigin]);
  const total = query.data?.pages[0]?.total ?? 0;
  // Điểm truy vấn mà data hiện tại thực sự thuộc về; null khi data chỉ là
  // placeholder của query trước (vừa đổi tâm map, fetch mới chưa xong).
  // Dùng để phân biệt "data mới quanh GPS" với "data cũ quanh chỗ khác".
  const dataCenter = query.isPlaceholderData ? null : (debounced ?? null);

  return { ...query, items, total, dataCenter };
}
