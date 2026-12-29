import {
  autocomplete,
  placeDetails,
  reverseGeocode as reverseGeocodeApi,
} from "./places";

export interface GeocodeHit {
  /** Nhãn ngắn (Goong main_text) để hiện trong bar hẹp. */
  label: string;
  /** Địa chỉ đầy đủ (hiện trong danh sách gợi ý). */
  full: string;
  /** Goong place_id — cần để resolve toạ độ khi chạm gợi ý. */
  placeId: string;
  /**
   * Goong autocomplete KHÔNG trả toạ độ: null tới khi resolveHit gọi place
   * detail. Vì vậy mọi chỗ đụng tới lat/lng phải chờ lúc chạm.
   */
  latitude: number | null;
  longitude: number | null;
}

export interface GeocodeCoords {
  latitude: number;
  longitude: number;
}

const TEXT_TIMEOUT_MS = 6000;
// Chạm gợi ý là thao tác tức thì: chờ lâu hơn ~8s thì người dùng đã gõ lại.
const PICK_TIMEOUT_MS = 8000;

function shortLabel(display: string): string {
  const parts = display
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.slice(0, 2).join(", ") || display;
}

// Tìm địa chỉ qua BE (BE gọi Goong Places Autocomplete, key nằm ở server).
// Bias quanh vùng đang xem để ưu tiên kết quả gần. Lỗi mạng/API trả [] để UI
// hiện "không tìm thấy" thay vì treo spinner.
export async function searchAddress(
  query: string,
  bias?: { latitude: number; longitude: number } | null,
): Promise<GeocodeHit[]> {
  try {
    const items = await autocomplete(
      query,
      bias?.latitude ?? null,
      bias?.longitude ?? null,
      TEXT_TIMEOUT_MS,
    );
    return items
      .map((it) => {
        const full = (it.description || it.primary).trim();
        const label = (it.primary || it.description).trim();
        return {
          placeId: it.placeId,
          full,
          label: label || full,
          latitude: null,
          longitude: null,
        };
      })
      .filter((h) => h.full && h.placeId);
  } catch {
    return [];
  }
}

// Chạm gợi ý -> lấy toạ độ từ place detail. Trả null khi BE/Goong lỗi để
// người dùng thấy thông báo rõ thay vì ghi nhận check-in không vị trí.
export async function resolveHit(
  hit: GeocodeHit,
): Promise<GeocodeCoords | null> {
  if (hit.latitude != null && hit.longitude != null) {
    return { latitude: hit.latitude, longitude: hit.longitude };
  }
  if (!hit.placeId) return null;
  try {
    const d = await placeDetails(hit.placeId, PICK_TIMEOUT_MS);
    if (typeof d.latitude !== "number" || typeof d.longitude !== "number") {
      return null;
    }
    return { latitude: d.latitude, longitude: d.longitude };
  } catch {
    return null;
  }
}

export async function reverseGeocode(
  latitude: number,
  longitude: number,
): Promise<GeocodeHit | null> {
  try {
    const r = await reverseGeocodeApi(latitude, longitude, TEXT_TIMEOUT_MS);
    const full = (r.address ?? r.name ?? "").trim();
    if (!full) return null;
    return {
      full,
      label: shortLabel(full),
      placeId: "",
      // GPS đã có sẵn toạ độ, chỉ cần địa chỉ — giữ nguyên coords của máy.
      latitude,
      longitude,
    };
  } catch {
    return null;
  }
}
