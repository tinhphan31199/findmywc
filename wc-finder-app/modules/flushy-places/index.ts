import { requireNativeModule } from "expo-modules-core";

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

interface FlushyPlacesNative {
  autocomplete(
    query: string,
    latitude?: number | null,
    longitude?: number | null,
  ): Promise<PlaceSuggestion[]>;
  placeDetails(placeId: string): Promise<PlaceDetails>;
}

// Expo Go / nền tảng không có native module -> trả null, caller tự fallback.
let native: FlushyPlacesNative | null = null;
try {
  native = requireNativeModule<FlushyPlacesNative>("FlushyPlaces");
} catch {
  native = null;
}

export const placesAvailable = native != null;

export async function autocomplete(
  query: string,
  latitude?: number | null,
  longitude?: number | null,
): Promise<PlaceSuggestion[]> {
  if (!native) return [];
  return native.autocomplete(query, latitude, longitude);
}

export async function placeDetails(placeId: string): Promise<PlaceDetails> {
  if (!native) throw new Error("PLACES_UNAVAILABLE");
  return native.placeDetails(placeId);
}
