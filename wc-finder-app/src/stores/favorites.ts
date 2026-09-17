import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type { NearbyToilet } from "../types";
import { useHistory } from "./history";
import { useToast } from "./toast";

// Kho yêu thích tách theo tài khoản: mỗi login thấy đúng list của mình,
// khách (chưa login) dùng kho guest riêng.
const keyFor = (accountId: string | null) =>
  `wc_favorites_${accountId ?? "guest"}`;

interface FavoritesState {
  items: NearbyToilet[];
  accountId: string | null;
  loaded: boolean;
  load: () => Promise<void>;
  switchAccount: (accountId: string | null) => Promise<void>;
  toggle: (toilet: NearbyToilet) => void;
  has: (id: string) => boolean;
}

export const useFavorites = create<FavoritesState>((set, get) => ({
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
        raw = await AsyncStorage.getItem("wc_favorites");
        if (raw) {
          await AsyncStorage.setItem(keyFor(null), raw).catch(() => {});
          await AsyncStorage.removeItem("wc_favorites").catch(() => {});
        }
      }
      set({ items: raw ? JSON.parse(raw) : [], accountId, loaded: true });
    } catch {
      set({ items: [], accountId, loaded: true });
    }
  },
  toggle: (toilet) => {
    const exists = get().items.some((t) => t.id === toilet.id);
    const items = exists
      ? get().items.filter((t) => t.id !== toilet.id)
      : [...get().items, toilet];
    set({ items });
    AsyncStorage.setItem(keyFor(get().accountId), JSON.stringify(items)).catch(
      () => {},
    );
    // Bấm tim -> toast trên tab bar + ghi lịch sử. Bỏ yêu thích thì
    // kèm Hoàn tác 5s (bấm là thêm lại).
    const title = toilet.name ?? "Nhà vệ sinh công cộng";
    useToast
      .getState()
      .show(
        exists ? `Đã bỏ yêu thích ${title}` : `Đã yêu thích ${title}`,
        exists
          ? { label: "Hoàn tác", onPress: () => get().toggle(toilet) }
          : undefined,
      );
    useHistory
      .getState()
      .log(exists ? "unfavorite" : "favorite", title, null, toilet.id);
  },
  has: (id) => get().items.some((t) => t.id === id),
}));
