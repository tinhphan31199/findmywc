import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { toiletApi } from "../services/toilets";
import { useConnectivity } from "../stores/connectivity";
import { useMapStore } from "../stores/mapStore";
import { useOffline } from "../stores/offline";
import { distanceMeters } from "../utils/distance";
import type { NearbyResponse, NearbyToilet, ResolvedPlace } from "../types";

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
const EMPTY_PLACES: ResolvedPlace[] = [];

interface NearbyPage extends NearbyResponse {
  offline?: {
    cachedAt: number | null;
    totalSaved: number;
  };
}

async function localFallback(
  center: { latitude: number; longitude: number },
  filters: Parameters<typeof toiletApi.nearby>[2],
  q?: string,
): Promise<NearbyPage | null> {
  await useOffline.getState().ensureHydrated();
  const fallback = useOffline
    .getState()
    .getNearbyFallback(center, filters, q);
  if (!fallback) return null;
  return {
    items: fallback.items,
    total: fallback.items.length,
    offline: {
      cachedAt: fallback.cachedAt,
      totalSaved: fallback.totalSaved,
    },
  };
}

// Spec section 22: debounce 300-500ms on map move, query by map center.
// Phân trang: trang đầu 20, kéo xuống nối thêm mỗi lần 10.
// q: từ khoá tìm kiếm text — BE xử lý (Elasticsearch, fallback ILIKE).
// selectedPlace: địa điểm user chọn trong các kết quả trùng tên; BE tìm WC
// quanh toạ độ này thay vì tự chọn ứng viên gần nhất.
export function useNearbyToilets(
  q?: string,
  selectedPlace?: ResolvedPlace | null,
  options?: { forceOffline?: boolean },
) {
  const forceOffline = options?.forceOffline ?? false;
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
      selectedPlace?.latitude ?? null,
      selectedPlace?.longitude ?? null,
      forceOffline,
    ],
    queryFn: async ({ pageParam }): Promise<NearbyPage> => {
      if (!debounced) throw new Error("missing map center");
      if (forceOffline || !useConnectivity.getState().online) {
        const cached = await localFallback(debounced, filters, q);
        if (cached) return cached;
        throw new Error(
          forceOffline
            ? "Chưa lưu WC nào quanh khu vực này trên máy."
            : "Không có kết nối mạng và chưa lưu WC quanh khu vực này.",
        );
      }
      try {
        const res = await toiletApi.nearby(
          debounced.latitude,
          debounced.longitude,
          filters,
          pageParam === 0 ? FIRST_PAGE : NEXT_PAGE,
          pageParam,
          q,
          selectedPlace
            ? {
                latitude: selectedPlace.latitude,
                longitude: selectedPlace.longitude,
              }
            : null,
        );
        useOffline.getState().cacheNearbyItems(res.items);
        return res;
      } catch (error) {
        const cached = await localFallback(debounced, filters, q);
        if (cached) return cached;
        throw error;
      }
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages, lastPageParam) => {
      if (lastPage.offline) return undefined;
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

  const resolvedPlace = query.data?.pages[0]?.place ?? null;
  // Data placeholder vẫn thuộc query cũ — ẩn địa danh cũ cho tới khi có
  // kết quả mới, nhưng vẫn giữ nguyên thứ tự/khoảng cách server trả về.
  // Khi user vừa chọn địa điểm khác, giữ địa điểm đó hiển thị trong lúc tải.
  const place = query.isPlaceholderData
    ? (selectedPlace ?? null)
    : resolvedPlace;
  const hasResolvedPlace = resolvedPlace != null;
  const pagePlaces = query.data?.pages[0]?.places;
  const places = useMemo<ResolvedPlace[]>(() => {
    if (!query.isPlaceholderData) {
      if (Array.isArray(pagePlaces) && pagePlaces.length > 0) {
        return pagePlaces;
      }
      return resolvedPlace ? [resolvedPlace] : EMPTY_PLACES;
    }
    return selectedPlace ? [selectedPlace] : EMPTY_PLACES;
  }, [query.isPlaceholderData, pagePlaces, resolvedPlace, selectedPlace]);

  // Khoảng cách/thời gian đi bộ hiển thị luôn tính từ vị trí GPS của
  // người dùng (không phải tâm bản đồ) — kéo map không làm số này đổi.
  // Backend trả distance theo điểm truy vấn (map center) nên override
  // lại, đồng thời sắp xếp lại để "WC gần bạn" đúng thứ tự gần -> xa.
  // Riêng kết quả quanh địa danh đã resolve: giữ distance/order từ BE
  // (tính từ địa danh) thay vì tính lại theo GPS người dùng.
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
    if (hasResolvedPlace || !distOrigin) return raw;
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
  }, [query.data, distOrigin, hasResolvedPlace]);
  const total = query.data?.pages[0]?.total ?? 0;
  // Điểm truy vấn mà data hiện tại thực sự thuộc về; null khi data chỉ là
  // placeholder của query trước (vừa đổi tâm map, fetch mới chưa xong).
  // Dùng để phân biệt "data mới quanh GPS" với "data cũ quanh chỗ khác".
  const dataCenter = query.isPlaceholderData ? null : (debounced ?? null);
  const offlinePage = query.data?.pages.find((p) => p.offline);
  const offline = Boolean(offlinePage);
  const offlineCachedAt = offlinePage?.offline?.cachedAt ?? null;
  const offlineTotalSaved = offlinePage?.offline?.totalSaved ?? 0;

  return {
    ...query,
    items,
    total,
    place,
    places,
    dataCenter,
    offline,
    offlineCachedAt,
    offlineTotalSaved,
  };
}
