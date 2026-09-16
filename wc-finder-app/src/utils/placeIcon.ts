// Icon riêng cho từng loại điểm (OSM shop sync).
// Marker giữ màu trạng thái (xanh/xám/đỏ/vàng), icon phân biệt loại hình.

export type PlaceKind =
  | "CONVENIENCE_STORE"
  | "SUPERMARKET"
  | "MALL"
  | "DEPARTMENT_STORE"
  | "PUBLIC"
  | "PRIVATE"
  | string
  | null
  | undefined;

export interface PlaceIcon {
  /** Emoji vẽ trong marker / card. */
  emoji: string;
  /** Nhãn tiếng Việt ngắn. */
  label: string;
}

const CONVENIENCE_BRANDS: { match: string[]; short: string }[] = [
  { match: ["circle k", "circlek"], short: "Circle K" },
  { match: ["gs25", "gs 25"], short: "GS25" },
  { match: ["winmart+", "winmart", "win mart"], short: "WinMart+" },
  { match: ["family mart", "familymart"], short: "FamilyMart" },
  { match: ["7-eleven", "7 eleven", "7eleven"], short: "7-Eleven" },
  { match: ["ministop"], short: "Ministop" },
  { match: ["bsmart", "b smart"], short: "B'smart" },
  { match: ["coop food", "co.op food"], short: "Co.op Food" },
];

const MALL_BRANDS: { match: string[]; short: string }[] = [
  { match: ["vincom"], short: "Vincom" },
  { match: ["aeon"], short: "Aeon Mall" },
  { match: ["lotte"], short: "Lotte Mart" },
  { match: ["coopmart", "co.opmart", "co opmart"], short: "Co.opmart" },
  { match: ["big c", "bigc", "go!"], short: "Big C / GO!" },
  { match: ["mega market", "mm mega"], short: "MM Mega" },
  { match: ["takashimaya"], short: "Takashimaya" },
  { match: ["diamond plaza"], short: "Diamond Plaza" },
  { match: ["saigon centre"], short: "Saigon Centre" },
];

function brandOf(name: string | null | undefined, table: { match: string[]; short: string }[]): string | null {
  if (!name) return null;
  const n = name.toLowerCase();
  for (const b of table) {
    if (b.match.some((m) => n.includes(m))) return b.short;
  }
  return null;
}

export function getPlaceIcon(
  toilet_type: PlaceKind,
  name?: string | null,
): PlaceIcon {
  switch (toilet_type) {
    case "CONVENIENCE_STORE": {
      const brand = brandOf(name, CONVENIENCE_BRANDS);
      return { emoji: "🏪", label: brand ?? "Cửa hàng tiện lợi" };
    }
    case "SUPERMARKET": {
      const brand = brandOf(name, MALL_BRANDS);
      return { emoji: "🛒", label: brand ?? "Siêu thị" };
    }
    case "MALL": {
      const brand = brandOf(name, MALL_BRANDS);
      return { emoji: "🏬", label: brand ?? "Trung tâm thương mại" };
    }
    case "DEPARTMENT_STORE":
      return { emoji: "🏢", label: "Cửa hàng bách hóa" };
    case "PRIVATE":
      return { emoji: "🚻", label: "WC nội bộ" };
    case "PUBLIC":
    default:
      return { emoji: "🚻", label: "WC công cộng" };
  }
}
