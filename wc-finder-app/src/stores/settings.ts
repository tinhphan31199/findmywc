import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { useMapStore } from "./mapStore";

const SETTINGS_KEY = "wc_settings";

export type DistanceUnit = "auto" | "m" | "km";

interface SettingsState {
  push: boolean;
  suggest: boolean;
  // Tự chọn + chỉ đường tới WC gần nhất khi mở app/bật GPS, kèm nút
  // tìm nhanh trên bản đồ. Tắt để bản đồ không tự vẽ đường.
  autoFind: boolean;
  distanceUnit: DistanceUnit;
  defaultRadius: number;
  loaded: boolean;
  load: () => Promise<void>;
  setPush: (v: boolean) => void;
  setSuggest: (v: boolean) => void;
  setAutoFind: (v: boolean) => void;
  setDistanceUnit: (u: DistanceUnit) => void;
  setDefaultRadius: (r: number) => void;
}

function persist(s: SettingsState) {
  AsyncStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({
      push: s.push,
      suggest: s.suggest,
      autoFind: s.autoFind,
      distanceUnit: s.distanceUnit,
      defaultRadius: s.defaultRadius,
    }),
  ).catch(() => {});
}

export const useSettings = create<SettingsState>((set, get) => ({
  push: true,
  suggest: false,
  autoFind: true,
  distanceUnit: "auto",
  defaultRadius: 2000,
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    try {
      const raw = await AsyncStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        set({
          push: s.push ?? true,
          suggest: s.suggest ?? false,
          autoFind: s.autoFind ?? true,
          distanceUnit: s.distanceUnit ?? "auto",
          defaultRadius: s.defaultRadius ?? 2000,
          loaded: true,
        });
        // Áp bán kính đã lưu vào bộ lọc bản đồ.
        useMapStore.getState().setFilters({ radius: s.defaultRadius ?? 2000 });
      } else {
        set({ loaded: true });
      }
    } catch {
      set({ loaded: true });
    }
  },
  setPush: (push) => {
    set({ push });
    persist(get());
  },
  setSuggest: (suggest) => {
    set({ suggest });
    persist(get());
  },
  setAutoFind: (autoFind) => {
    set({ autoFind });
    persist(get());
  },
  setDistanceUnit: (distanceUnit) => {
    set({ distanceUnit });
    persist(get());
  },
  setDefaultRadius: (defaultRadius) => {
    set({ defaultRadius });
    persist(get());
    useMapStore.getState().setFilters({ radius: defaultRadius });
  },
}));
