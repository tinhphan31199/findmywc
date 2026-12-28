import { toiletApi } from "./toilets";
import { useOffline, type OfflineCenter } from "../stores/offline";
import type { NearbyFilters } from "../types";

const PAGE_SIZE = 100;
const MAX_ITEMS = 1000;
const MAX_PAGES = 10;

export interface OfflineDownloadResult {
  count: number;
  total: number;
  radius: number;
  center: OfflineCenter;
  savedAt: number;
}

export async function downloadOfflineArea(
  center: OfflineCenter,
  radius: number,
): Promise<OfflineDownloadResult> {
  const store = useOffline.getState();
  await store.ensureHydrated();
  if (store.downloading) {
    throw new Error("Đang tải khu vực khác. Vui lòng đợi hoàn tất.");
  }
  const boundedRadius = Math.max(100, Math.min(10000, Math.round(radius)));
  const filters: NearbyFilters = { radius: boundedRadius, sort: "distance" };
  useOffline.getState().startDownload();
  const seen = new Set<string>();
  let total = 0;
  let offset = 0;
  let pages = 0;
  try {
    while (pages < MAX_PAGES && seen.size < MAX_ITEMS) {
      const limit = Math.min(PAGE_SIZE, MAX_ITEMS - seen.size);
      const res = await toiletApi.nearby(
        center.latitude,
        center.longitude,
        filters,
        limit,
        offset,
      );
      total = res.total;
      if (!res.items.length) break;
      for (const item of res.items) seen.add(item.id);
      useOffline.getState().cacheNearbyItems(res.items);
      offset += res.items.length;
      pages += 1;
      const target = Math.min(Math.max(total, seen.size), MAX_ITEMS);
      useOffline.getState().setDownloadProgress({
        loaded: seen.size,
        total: target,
      });
      if (seen.size >= MAX_ITEMS) break;
      if (seen.size >= total) break;
      if (res.items.length < limit) break;
    }
    const cached = useOffline.getState().toilets;
    const items = [...seen]
      .map((id) => cached[id])
      .filter((t): t is NonNullable<typeof t> => !!t);
    const now = Date.now();
    useOffline.getState().saveDownloadedArea(center, boundedRadius, items);
    await useOffline.getState().persistNow();
    return {
      count: items.length,
      total,
      radius: boundedRadius,
      center,
      savedAt: now,
    };
  } catch (e) {
    useOffline.getState().failDownload();
    await useOffline.getState().persistNow().catch(() => {});
    throw e;
  }
}
