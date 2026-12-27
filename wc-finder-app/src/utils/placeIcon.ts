// Icon riêng cho từng loại điểm (OSM shop sync).
// Marker giữ màu trạng thái (xanh/xám/đỏ/vàng), icon phân biệt loại hình.

export type PlaceKind =
  | "CONVENIENCE_STORE"
  | "SUPERMARKET"
  | "MALL"
  | "DEPARTMENT_STORE"
  | "GAS_STATION"
  | "PUBLIC"
  | "RESTAURANT"
  | "CAFE"
  | "TRANSPORT"
  | "PARK"
  | "HOSPITAL"
  | "OTHER"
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

const GAS_BRANDS: { match: string[]; short: string }[] = [
  { match: ["petrolimex"], short: "Petrolimex" },
  { match: ["pv oil", "pvoil"], short: "PV Oil" },
  { match: ["saigon petro", "saigonpetro", "sg petro"], short: "Saigon Petro" },
  { match: ["comeco"], short: "Comeco" },
  { match: ["mipec"], short: "Mipec" },
  { match: ["totalenergies", "total"], short: "TotalEnergies" },
  { match: ["shell"], short: "Shell" },
  { match: ["idemitsu"], short: "Idemitsu" },
];

function brandOf(name: string | null | undefined, table: { match: string[]; short: string }[]): string | null {
  if (!name) return null;
  const n = name.toLowerCase();
  for (const b of table) {
    if (b.match.some((m) => n.includes(m))) return b.short;
  }
  return null;
}

const CATEGORY_LABELS: Record<string, string> = {
  CONVENIENCE_STORE: "Cửa hàng tiện lợi",
  SUPERMARKET: "Siêu thị",
  MALL: "Trung tâm thương mại",
  DEPARTMENT_STORE: "Cửa hàng bách hóa",
  GAS_STATION: "Cây xăng",
  RESTAURANT: "Nhà hàng",
  CAFE: "Quán cà phê",
  TRANSPORT: "Giao thông / bến tàu",
  PARK: "Công viên",
  HOSPITAL: "Bệnh viện",
  OTHER: "Khác",
  PRIVATE: "WC nội bộ",
  PUBLIC: "WC công cộng",
};

// Nhãn danh mục trơn (không brand) — dùng khi brand label trùng tên điểm.
export function placeCategoryLabel(kind: PlaceKind): string {
  const key = (kind ?? "").trim().toUpperCase();
  return CATEGORY_LABELS[key] ?? "WC công cộng";
}

export function getPlaceIcon(
  toilet_type: PlaceKind,
  name?: string | null,
): PlaceIcon {
  const kind = (toilet_type ?? "").trim().toUpperCase();
  switch (kind) {
    case "CONVENIENCE_STORE": {
      const brand = brandOf(name, CONVENIENCE_BRANDS);
      return { emoji: "🏪", label: brand ?? placeCategoryLabel(kind) };
    }
    case "SUPERMARKET": {
      const brand = brandOf(name, MALL_BRANDS);
      return { emoji: "🛒", label: brand ?? placeCategoryLabel(kind) };
    }
    case "MALL": {
      const brand = brandOf(name, MALL_BRANDS);
      return { emoji: "🏬", label: brand ?? placeCategoryLabel(kind) };
    }
    case "DEPARTMENT_STORE":
      return { emoji: "🏢", label: placeCategoryLabel(kind) };
    case "GAS_STATION": {
      const brand = brandOf(name, GAS_BRANDS);
      return { emoji: "⛽", label: brand ?? placeCategoryLabel(kind) };
    }
    case "RESTAURANT":
      return { emoji: "🍽️", label: placeCategoryLabel(kind) };
    case "CAFE":
      return { emoji: "☕", label: placeCategoryLabel(kind) };
    case "TRANSPORT":
      return { emoji: "🚉", label: placeCategoryLabel(kind) };
    case "PARK":
      return { emoji: "🌳", label: placeCategoryLabel(kind) };
    case "HOSPITAL":
      return { emoji: "🏥", label: placeCategoryLabel(kind) };
    case "OTHER":
    case "PRIVATE":
    case "PUBLIC":
    default:
      return { emoji: "🚻", label: placeCategoryLabel(kind) };
  }
}
