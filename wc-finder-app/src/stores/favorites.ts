import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type { NearbyToilet } from "../types";

const FAV_KEY = "wc_favorites";

interface FavoritesState {
  items: NearbyToilet[];
  loaded: boolean;
  load: () => Promise<void>;
  toggle: (toilet: NearbyToilet) => void;
  has: (id: string) => boolean;
}

export const useFavorites = create<FavoritesState>((set, get) => ({
  items: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    try {
      const raw = await AsyncStorage.getItem(FAV_KEY);
      set({ items: raw ? JSON.parse(raw) : [], loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  toggle: (toilet) => {
    const exists = get().items.some((t) => t.id === toilet.id);
    const items = exists
      ? get().items.filter((t) => t.id !== toilet.id)
      : [...get().items, toilet];
    set({ items });
    AsyncStorage.setItem(FAV_KEY, JSON.stringify(items)).catch(() => {});
  },
  has: (id) => get().items.some((t) => t.id === id),
}));
