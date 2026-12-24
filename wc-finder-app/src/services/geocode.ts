export interface GeocodeHit {
  /** Nhãn ngắn 2 phần đầu của địa chỉ (để hiện trong bar hẹp). */
  label: string;
  /** Địa chỉ đầy đủ (hiện trong danh sách gợi ý). */
  full: string;
  latitude: number;
  longitude: number;
}

// Tìm địa chỉ bằng Nominatim (OSM): miễn phí, không cần key — cùng nguồn
// dữ liệu OSM với OSRM đang dùng cho lộ trình.
const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_REVERSE = "https://nominatim.openstreetmap.org/reverse";

interface NominatimRow {
  display_name?: string;
  lat?: string;
  lon?: string;
}

function shortLabel(display: string): string {
  const parts = display
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.slice(0, 2).join(", ") || display;
}

// Bias quanh vị trí đang xem (viewbox ~0.7°) nhưng không giới hạn cứng
// (không bounded) để vẫn tìm được địa chỉ ngoài khung nhìn.
export async function searchAddress(
  query: string,
  bias?: { latitude: number; longitude: number } | null,
): Promise<GeocodeHit[]> {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "6",
    "accept-language": "vi",
    countrycodes: "vn",
  });
  if (bias) {
    const d = 0.35;
    params.set(
      "viewbox",
      `${bias.longitude - d},${bias.latitude + d},${bias.longitude + d},${bias.latitude - d}`,
    );
  }
  // Không có timeout sẽ treo spinner mãi khi mạng chậm: 6s thì bỏ.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${NOMINATIM}?${params.toString()}`, {
      signal: ctrl.signal,
      headers: {
        // Nominatim yêu cầu tự nhận diện client.
        "User-Agent": "Flushy-wc-finder/1.0 (Android app)",
        "Accept-Language": "vi",
      },
    });
    if (!res.ok) return [];
    const json: unknown = await res.json();
    if (!Array.isArray(json)) return [];
    const hits: GeocodeHit[] = [];
    for (const row of json as NominatimRow[]) {
      const full = String(row.display_name ?? "").trim();
      const latitude = Number(row.lat);
      const longitude = Number(row.lon);
      if (!full || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        continue;
      }
      hits.push({ full, label: shortLabel(full), latitude, longitude });
    }
    return hits;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function reverseGeocode(
  latitude: number,
  longitude: number,
): Promise<GeocodeHit | null> {
  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: "jsonv2",
    "accept-language": "vi",
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${NOMINATIM_REVERSE}?${params.toString()}`, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Flushy-wc-finder/1.0 (Android app)",
        "Accept-Language": "vi",
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as NominatimRow | null;
    const full = String(json?.display_name ?? "").trim();
    if (!full) return null;
    return { full, label: shortLabel(full), latitude, longitude };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
