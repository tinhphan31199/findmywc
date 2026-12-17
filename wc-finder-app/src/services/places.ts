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

// Tìm địa chỉ qua BE — BE proxy Google Places API (New), key nằm ở server
// (key maps nhúng trong APK bị giới hạn Android, không dùng cho server được).
export async function autocomplete(
  query: string,
  latitude?: number | null,
  longitude?: number | null,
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
  );
  return r.items ?? [];
}

export async function placeDetails(placeId: string): Promise<PlaceDetails> {
  await ensureToken().catch(() => null);
  return api.get<PlaceDetails>(`/places/${encodeURIComponent(placeId)}`, true);
}
