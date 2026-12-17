import { create } from "zustand";
import type { AreaSelection, NearbyFilters, NearbyToilet } from "../types";

interface MapState {
  // Map center drives the nearby query (spec section 22: debounce, query by center).
  center: { latitude: number; longitude: number } | null;
  userLocation: { latitude: number; longitude: number } | null;
  // Fix GPS đầu tiên của phiên bật định vị: chốt làm điểm đi cho lộ trình.
  // Đang di chuyển thì lộ trình chỉ tính 1 lần từ fix này, không bám theo
  // từng bước dịch chuyển.
  gpsOrigin: { latitude: number; longitude: number } | null;
  // Điểm đi nhập tay (GPS tắt): chỉ dùng khi không có userLocation.
  routeStart: { latitude: number; longitude: number; label: string } | null;
  selected: NearbyToilet | null;
  filters: NearbyFilters;
  area: AreaSelection | null;
  // One-shot focus request: HomeScreen animates camera when focusSeq changes.
  focus: {
    latitude: number;
    longitude: number;
    id?: string;
    name?: string | null;
    // true: chỉ bay camera, không đổi query center (auto-find gần GPS —
    // tránh trigger thêm 1 query /nearby trùng với query quanh GPS).
    keepCenter?: boolean;
  } | null;
  focusSeq: number;
  setCenter: (c: { latitude: number; longitude: number }) => void;
  setUserLocation: (c: { latitude: number; longitude: number } | null) => void;
  setGpsOrigin: (c: { latitude: number; longitude: number } | null) => void;
  setRouteStart: (
    p: { latitude: number; longitude: number; label: string } | null,
  ) => void;
  select: (t: NearbyToilet | null) => void;
  setFilters: (f: Partial<NearbyFilters>) => void;
  resetFilters: (defaultRadius?: number) => void;
  setArea: (a: AreaSelection | null) => void;
  focusOn: (c: {
    latitude: number;
    longitude: number;
    id?: string;
    name?: string | null;
    keepCenter?: boolean;
  }) => void;
  clearFocus: () => void;
}

export const useMapStore = create<MapState>((set) => ({
  center: null,
  userLocation: null,
  gpsOrigin: null,
  routeStart: null,
  selected: null,
  filters: { radius: 2000, sort: "smart" },
  area: null,
  focus: null,
  focusSeq: 0,
  setCenter: (center) => set({ center }),
  setUserLocation: (userLocation) => set({ userLocation }),
  setGpsOrigin: (gpsOrigin) => set({ gpsOrigin }),
  setRouteStart: (routeStart) => set({ routeStart }),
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
