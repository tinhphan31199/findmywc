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

export interface HistoryEntry {
  id: string;
  type: HistoryType;
  title: string;
  detail?: string | null;
  toiletId?: string | null;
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
