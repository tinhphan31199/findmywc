import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

const keyFor = (accountId: string | null) =>
  `wc_history_${accountId ?? "guest"}`;
const MAX_ITEMS = 100;

export type HistoryType =
  | "search"
  | "filter"
  | "favorite"
  | "unfavorite"
  | "review"
  | "checkin";

export type SearchKind = "text" | "address" | "ai";

export interface HistoryPlace {
  latitude: number;
  longitude: number;
  id?: string | null;
  name?: string | null;
  address?: string | null;
}

export interface HistoryEntry {
  id: string;
  type: HistoryType;
  title: string;
  detail?: string | null;
  toiletId?: string | null;
  query?: string | null;
  searchKind?: SearchKind | null;
  place?: HistoryPlace | null;
  createdAt: number;
}

interface HistoryState {
  items: HistoryEntry[];
  accountId: string | null;
  loaded: boolean;
  load: () => Promise<void>;
  switchAccount: (accountId: string | null) => Promise<void>;
  log: (
    type: HistoryType,
    title: string,
    detail?: string | null,
    toiletId?: string | null,
  ) => void;
  logSearch: (
    kind: SearchKind,
    params: { query: string; place?: HistoryPlace | null },
  ) => void;
  remove: (id: string) => void;
  clear: () => void;
}

export const useHistory = create<HistoryState>((set, get) => ({
  items: [],
  accountId: null,
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    await get().switchAccount(get().accountId);
  },
  switchAccount: async (accountId) => {
    try {
      let raw = await AsyncStorage.getItem(keyFor(accountId));
      if (!raw && accountId === null) {
        // Nhận dữ liệu guest cũ (key chung trước đây) sang kho guest mới.
        raw = await AsyncStorage.getItem("wc_history");
        if (raw) {
          await AsyncStorage.setItem(keyFor(null), raw).catch(() => {});
          await AsyncStorage.removeItem("wc_history").catch(() => {});
        }
      }
      set({ items: raw ? JSON.parse(raw) : [], accountId, loaded: true });
    } catch {
      set({ items: [], accountId, loaded: true });
    }
  },
  log: (type, title, detail, toiletId) => {
    const entry: HistoryEntry = {
      id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      type,
      title,
      detail: detail ?? null,
      toiletId: toiletId ?? null,
      createdAt: Date.now(),
    };
    const items = [entry, ...get().items].slice(0, MAX_ITEMS);
    set({ items });
    AsyncStorage.setItem(keyFor(get().accountId), JSON.stringify(items)).catch(
      () => {},
    );
  },
  logSearch: (kind, params) => {
    const query = params.query.trim();
    if (!query) return;
    const title =
      kind === "address"
        ? `Tìm theo địa chỉ "${query}"`
        : `Tìm kiếm "${query}"`;
    const place = params.place
      ? {
          latitude: params.place.latitude,
          longitude: params.place.longitude,
          id: params.place.id ?? null,
          name: params.place.name ?? null,
          address: params.place.address ?? null,
        }
      : null;
    const entry: HistoryEntry = {
      id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      type: "search",
      title,
      detail: null,
      toiletId: null,
      query,
      searchKind: kind,
      place,
      createdAt: Date.now(),
    };
    const items = [entry, ...get().items].slice(0, MAX_ITEMS);
    set({ items });
    AsyncStorage.setItem(keyFor(get().accountId), JSON.stringify(items)).catch(
      () => {},
    );
  },
  clear: () => {
    set({ items: [] });
    AsyncStorage.removeItem(keyFor(get().accountId)).catch(() => {});
  },
  remove: (id) => {
    const items = get().items.filter((e) => e.id !== id);
    set({ items });
    AsyncStorage.setItem(keyFor(get().accountId), JSON.stringify(items)).catch(
      () => {},
    );
  },
}));

function legacySearchQuery(title: string): string {
  return title
    .replace(/^Tìm kiếm "|"$|^Tìm theo địa chỉ "/g, "")
    .replace(/"$/g, "")
    .trim();
}

export function historySearchQuery(
  entry: Pick<HistoryEntry, "title"> & { query?: string | null },
): string {
  const stored = entry.query?.trim();
  return stored ? stored : legacySearchQuery(entry.title);
}

export function logSearch(
  kind: SearchKind,
  params: { query: string; place?: HistoryPlace | null },
): void {
  useHistory.getState().logSearch(kind, params);
}
