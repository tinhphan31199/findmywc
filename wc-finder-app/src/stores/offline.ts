import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type {
  NearbyFilters,
  NearbyToilet,
  ToiletDetail,
} from "../types";

export const OFFLINE_CACHE_KEY = "wc_offline_cache";
const MAX_TOILETS = 2000;
const MAX_DETAILS = 300;
const PERSIST_DELAY_MS = 250;

export interface OfflineCenter {
  latitude: number;
  longitude: number;
}

export interface CachedNearby extends NearbyToilet {
  cachedAt: number;
}

export interface CachedDetailRecord {
  data: ToiletDetail;
  cachedAt: number;
}

export interface SavedAreaMeta {
  center: OfflineCenter;
  radius: number;
  count: number;
  savedAt: number;
}

export interface DownloadProgress {
  loaded: number;
  total: number;
}

export interface OfflineFallbackResult {
  items: NearbyToilet[];
  cachedAt: number | null;
  totalSaved: number;
}

interface OfflineState {
  hydrated: boolean;
  toilets: Record<string, CachedNearby>;
  details: Record<string, CachedDetailRecord>;
  lastSavedAt: number | null;
  lastDownload: SavedAreaMeta | null;
  downloading: boolean;
  downloadProgress: DownloadProgress | null;
  hydrate: () => Promise<void>;
  ensureHydrated: () => Promise<void>;
  cacheNearbyItems: (items: NearbyToilet[]) => void;
  cacheDetail: (detail: ToiletDetail) => void;
  saveDownloadedArea: (
    center: OfflineCenter,
    radius: number,
    items: NearbyToilet[],
  ) => void;
  getNearbyFallback: (
    center: OfflineCenter,
    filters: NearbyFilters,
    q?: string,
  ) => OfflineFallbackResult | null;
  getToilet: (id: string) => NearbyToilet | null;
  getDetail: (id: string) => ToiletDetail | null;
  startDownload: () => void;
  setDownloadProgress: (progress: DownloadProgress) => void;
  failDownload: () => void;
  persistNow: () => Promise<void>;
  clearOffline: () => Promise<void>;
}

let hydratePromise: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function normalizeSearch(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function detailFromNearby(t: NearbyToilet): ToiletDetail {
  return {
    id: t.id,
    name: t.name,
    toilet_type: t.toilet_type ?? null,
    address: t.address ?? null,
    ward: t.ward ?? null,
    landmarks: t.landmarks ?? null,
    content: null,
    gender: null,
    location: { latitude: t.latitude, longitude: t.longitude },
    rating: t.rating,
    review_count: t.review_count ?? 0,
    is_free: t.is_free,
    open_now: t.open_now,
    opening_hours: null,
    features: {
      wheelchair: null,
      baby_changing: null,
      bidet: null,
      shower: null,
    },
    verification: {
      status: t.verification_status ?? "UNVERIFIED",
      last_verified_at: t.last_verified_at ?? null,
    },
    photos: [],
  };
}

function capRecord<T extends { cachedAt: number }>(
  record: Record<string, T>,
  max: number,
): Record<string, T> {
  const entries = Object.entries(record);
  if (entries.length <= max) return record;
  entries.sort((a, b) => b[1].cachedAt - a[1].cachedAt);
  return Object.fromEntries(entries.slice(0, max));
}

function validToilet(value: unknown): value is NearbyToilet {
  if (!value || typeof value !== "object") return false;
  const t = value as Partial<NearbyToilet>;
  return (
    typeof t.id === "string" &&
    typeof t.latitude === "number" &&
    Number.isFinite(t.latitude) &&
    typeof t.longitude === "number" &&
    Number.isFinite(t.longitude)
  );
}

function cacheRecordFrom(
  items: NearbyToilet[],
  base: Record<string, CachedNearby>,
  now: number,
): Record<string, CachedNearby> {
  const next = { ...base };
  for (const item of items) {
    if (!validToilet(item)) continue;
    next[item.id] = { ...item, cachedAt: now };
  }
  return next;
}

function snapshotPayload() {
  const s = useOffline.getState();
  return JSON.stringify({
    version: 1,
    toilets: s.toilets,
    details: s.details,
    lastSavedAt: s.lastSavedAt,
    lastDownload: s.lastDownload,
  });
}

async function writeSnapshot(): Promise<void> {
  try {
    await AsyncStorage.setItem(OFFLINE_CACHE_KEY, snapshotPayload());
  } catch {
    // bộ nhớ máy đầy / AsyncStorage lỗi -> bỏ qua, cache RAM vẫn dùng được
  }
}

function schedulePersist(delayMs = PERSIST_DELAY_MS): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void writeSnapshot();
  }, delayMs);
  (persistTimer as unknown as { unref?: () => void }).unref?.();
}

function clearPersistTimer(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
}

function summaryFromDetail(
  detail: ToiletDetail,
  existing: CachedNearby | undefined,
  now: number,
): CachedNearby | null {
  const lat = detail.location?.latitude;
  const lng = detail.location?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  return {
    id: detail.id,
    name: detail.name,
    toilet_type: detail.toilet_type ?? existing?.toilet_type ?? null,
    address: detail.address ?? existing?.address ?? null,
    ward: detail.ward ?? existing?.ward ?? null,
    landmarks: detail.landmarks ?? existing?.landmarks ?? null,
    latitude: lat,
    longitude: lng,
    distance_meters: existing?.distance_meters ?? 0,
    walking_minutes: existing?.walking_minutes ?? 0,
    is_free: detail.is_free,
    open_now: detail.open_now,
    rating: detail.rating,
    review_count: detail.review_count,
    verification_status:
      detail.verification?.status ??
      existing?.verification_status ??
      "UNVERIFIED",
    last_verified_at:
      detail.verification?.last_verified_at ??
      existing?.last_verified_at ??
      null,
    cachedAt: now,
  };
}

export const useOffline = create<OfflineState>((set, get) => ({
  hydrated: false,
  toilets: {},
  details: {},
  lastSavedAt: null,
  lastDownload: null,
  downloading: false,
  downloadProgress: null,
  hydrate: () => {
    if (get().hydrated) return Promise.resolve();
    if (hydratePromise) return hydratePromise;
    hydratePromise = (async () => {
      let storedToilets: Record<string, CachedNearby> = {};
      let storedDetails: Record<string, CachedDetailRecord> = {};
      let storedLastSaved: number | null = null;
      let storedDownload: SavedAreaMeta | null = null;
      try {
        const raw = await AsyncStorage.getItem(OFFLINE_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            toilets?: Record<string, CachedNearby>;
            details?: Record<string, CachedDetailRecord>;
            lastSavedAt?: number;
            lastDownload?: SavedAreaMeta;
          };
          if (parsed?.toilets && typeof parsed.toilets === "object") {
            const now = Date.now();
            for (const [id, item] of Object.entries(parsed.toilets)) {
              if (!validToilet(item)) continue;
              storedToilets[id] = {
                ...item,
                cachedAt:
                  typeof item.cachedAt === "number" ? item.cachedAt : now,
              };
            }
          }
          if (parsed?.details && typeof parsed.details === "object") {
            for (const [id, record] of Object.entries(parsed.details)) {
              if (!record || typeof record !== "object") continue;
              if (!record.data || typeof record.data.id !== "string") continue;
              storedDetails[id] = {
                data: record.data,
                cachedAt:
                  typeof record.cachedAt === "number"
                    ? record.cachedAt
                    : Date.now(),
              };
            }
          }
          if (typeof parsed?.lastSavedAt === "number") {
            storedLastSaved = parsed.lastSavedAt;
          }
          const ld = parsed?.lastDownload;
          if (
            ld &&
            typeof ld.savedAt === "number" &&
            typeof ld.radius === "number" &&
            ld.center &&
            typeof ld.center.latitude === "number" &&
            typeof ld.center.longitude === "number"
          ) {
            storedDownload = ld;
          }
        }
      } catch {
        // cache hỏng -> bắt đầu rỗng
      }
      set((state) => {
        const mergedToilets = capRecord(
          { ...storedToilets, ...state.toilets },
          MAX_TOILETS,
        );
        const mergedDetails = capRecord(
          { ...storedDetails, ...state.details },
          MAX_DETAILS,
        );
        const savedCandidates = [storedLastSaved, state.lastSavedAt].filter(
          (v): v is number => typeof v === "number",
        );
        return {
          hydrated: true,
          toilets: mergedToilets,
          details: mergedDetails,
          lastSavedAt: savedCandidates.length
            ? Math.max(...savedCandidates)
            : null,
          lastDownload: state.lastDownload ?? storedDownload,
        };
      });
    })().finally(() => {
      hydratePromise = null;
    });
    return hydratePromise;
  },
  ensureHydrated: async () => {
    if (!get().hydrated) await get().hydrate();
  },
  cacheNearbyItems: (items) => {
    if (!items.length) return;
    const now = Date.now();
    set((state) => ({
      toilets: capRecord(
        cacheRecordFrom(items, state.toilets, now),
        MAX_TOILETS,
      ),
      lastSavedAt: now,
    }));
    schedulePersist();
  },
  cacheDetail: (detail) => {
    if (!detail || typeof detail.id !== "string") return;
    const now = Date.now();
    set((state) => {
      const details = capRecord(
        {
          ...state.details,
          [detail.id]: { data: detail, cachedAt: now },
        },
        MAX_DETAILS,
      );
      const summary = summaryFromDetail(
        detail,
        state.toilets[detail.id],
        now,
      );
      const toilets = summary
        ? capRecord(
            { ...state.toilets, [detail.id]: summary },
            MAX_TOILETS,
          )
        : state.toilets;
      return { details, toilets, lastSavedAt: now };
    });
    schedulePersist();
  },
  saveDownloadedArea: (center, radius, items) => {
    const now = Date.now();
    const valid = items.filter(validToilet);
    set((state) => ({
      toilets: capRecord(
        cacheRecordFrom(valid, state.toilets, now),
        MAX_TOILETS,
      ),
      lastSavedAt: now,
      lastDownload: {
        center: { latitude: center.latitude, longitude: center.longitude },
        radius,
        count: valid.length,
        savedAt: now,
      },
      downloading: false,
      downloadProgress: null,
    }));
    schedulePersist(120);
  },
  getNearbyFallback: (center, filters, q) => {
    const state = get();
    const all = Object.values(state.toilets);
    if (!all.length) return null;
    const keyword = normalizeSearch(q);
    let pool = all;
    if (!keyword) {
      const radius = filters.radius > 0 ? filters.radius : 2000;
      pool = all.filter(
        (t) => haversineMeters(center, t) <= radius,
      );
      if (!pool.length) return null;
    }
    let items: CachedNearby[] = pool.map((t) => {
      const d = haversineMeters(center, t);
      return {
        ...t,
        distance_meters: Math.round(d),
        walking_minutes: Math.round((d / 80) * 10) / 10,
      };
    });
    if (keyword) {
      items = items.filter(
        (t) =>
          normalizeSearch(t.name).includes(keyword) ||
          normalizeSearch(t.address).includes(keyword) ||
          normalizeSearch(t.ward).includes(keyword) ||
          normalizeSearch(t.landmarks).includes(keyword),
      );
    }
    if (filters.free_only) items = items.filter((t) => t.is_free === true);
    if (filters.open_now) items = items.filter((t) => t.open_now === true);
    if (filters.toilet_type) {
      const type = filters.toilet_type.trim().toUpperCase();
      items = items.filter(
        (t) => (t.toilet_type ?? "").trim().toUpperCase() === type,
      );
    }
    items.sort((a, b) => a.distance_meters - b.distance_meters);
    const timestampSource = (items.length ? items : pool).map(
      (t) => t.cachedAt,
    );
    const latest = timestampSource.length
      ? Math.max(...timestampSource)
      : state.lastSavedAt;
    return {
      items,
      cachedAt: latest ?? null,
      totalSaved: pool.length,
    };
  },
  getToilet: (id) => {
    const state = get();
    const stored = state.toilets[id];
    if (stored) return stored;
    const detail = state.details[id]?.data;
    if (!detail) return null;
    const summary = summaryFromDetail(detail, undefined, Date.now());
    return summary;
  },
  getDetail: (id) => {
    const state = get();
    const stored = state.details[id];
    if (stored) return stored.data;
    const t = state.toilets[id];
    return t ? detailFromNearby(t) : null;
  },
  startDownload: () =>
    set({
      downloading: true,
      downloadProgress: { loaded: 0, total: 0 },
    }),
  setDownloadProgress: (progress) => set({ downloadProgress: progress }),
  failDownload: () =>
    set({ downloading: false, downloadProgress: null }),
  persistNow: async () => {
    await get().ensureHydrated();
    clearPersistTimer();
    await writeSnapshot();
  },
  clearOffline: async () => {
    if (!get().hydrated && hydratePromise) {
      try {
        await hydratePromise;
      } catch {
        // ignore
      }
    }
    clearPersistTimer();
    set({
      hydrated: true,
      toilets: {},
      details: {},
      lastSavedAt: null,
      lastDownload: null,
      downloading: false,
      downloadProgress: null,
    });
    try {
      await AsyncStorage.removeItem(OFFLINE_CACHE_KEY);
    } catch {
      // ignore
    }
  },
}));
