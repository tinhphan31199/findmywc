import { api } from "./api";
import { ensureToken } from "./session";

export interface PlaceSuggestion {
  placeId: string;
  primary: string;
  secondary: string;
  description: string;
}

export interface PlaceDetails {
  placeId: string;
  name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface PlaceReverse {
  name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

// Tìm địa chỉ qua BE — BE proxy Goong Places Autocomplete (key nằm ở server,
// không nhúng vào app). BE bắt buộc token: khách dùng token ẩn danh của máy.
export async function autocomplete(
  query: string,
  latitude?: number | null,
  longitude?: number | null,
  timeoutMs = 15000,
): Promise<PlaceSuggestion[]> {
  const params = new URLSearchParams({ q: query });
  if (latitude != null && longitude != null) {
    params.set("lat", String(latitude));
    params.set("lng", String(longitude));
  }
  await ensureToken().catch(() => null);
  const r = await api.get<{ items: PlaceSuggestion[] }>(
    `/places/autocomplete?${params.toString()}`,
    true,
    timeoutMs,
  );
  return r.items ?? [];
}

export async function placeDetails(
  placeId: string,
  timeoutMs = 15000,
): Promise<PlaceDetails> {
  await ensureToken().catch(() => null);
  return api.get<PlaceDetails>(
    `/places/${encodeURIComponent(placeId)}`,
    true,
    timeoutMs,
  );
}

// GPS -> địa chỉ. Autocomplete của Goong không trả toạ độ nên chiều ngược lại
// phải đi qua Geocode V2, BE phơi ra thành route /places/reverse.
export async function reverseGeocode(
  latitude: number,
  longitude: number,
  timeoutMs = 15000,
): Promise<PlaceReverse> {
  const params = new URLSearchParams({
    lat: String(latitude),
    lng: String(longitude),
  });
  await ensureToken().catch(() => null);
  return api.get<PlaceReverse>(
    `/places/reverse?${params.toString()}`,
    true,
    timeoutMs,
  );
}
