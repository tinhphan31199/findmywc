import { create } from "zustand";
import type { AreaSelection, NearbyFilters, NearbyToilet } from "../types";

interface MapState {
  // Map center drives the nearby query (spec section 22: debounce, query by center).
  center: { latitude: number; longitude: number } | null;
  userLocation: { latitude: number; longitude: number } | null;
  selected: NearbyToilet | null;
  filters: NearbyFilters;
  area: AreaSelection | null;
  // One-shot focus request: HomeScreen animates camera when focusSeq changes.
  focus: {
    latitude: number;
    longitude: number;
    id?: string;
    name?: string | null;
  } | null;
  focusSeq: number;
  setCenter: (c: { latitude: number; longitude: number }) => void;
  setUserLocation: (c: { latitude: number; longitude: number } | null) => void;
  select: (t: NearbyToilet | null) => void;
  setFilters: (f: Partial<NearbyFilters>) => void;
  resetFilters: (defaultRadius?: number) => void;
  setArea: (a: AreaSelection | null) => void;
  focusOn: (c: {
    latitude: number;
    longitude: number;
    id?: string;
    name?: string | null;
  }) => void;
  clearFocus: () => void;
}

export const useMapStore = create<MapState>((set) => ({
  center: null,
  userLocation: null,
  selected: null,
  filters: { radius: 2000, sort: "smart" },
  area: null,
  focus: null,
  focusSeq: 0,
  setCenter: (center) => set({ center }),
  setUserLocation: (userLocation) => set({ userLocation }),
  select: (selected) => set({ selected }),
  setFilters: (patch) =>
    set((s) => ({ filters: { ...s.filters, ...patch } })),
  // Xóa toàn bộ lọc về mặc định + gỡ khu vực đang chọn.
  resetFilters: (defaultRadius = 2000) =>
    set({ filters: { radius: defaultRadius, sort: "smart" }, area: null }),
  setArea: (area) => set({ area }),
  focusOn: (focus) => set((s) => ({ focus, focusSeq: s.focusSeq + 1 })),
  clearFocus: () => set({ focus: null }),
}));
