export const CARD_BG_RATIO = 720 / 216;
export const CARD_BG_ART = {
  PUBLIC: {
    source: require("./art/cardBgSource/PUBLIC.webp"),
  },
  CONVENIENCE_STORE: {
    source: require("./art/cardBgSource/CONVENIENCE_STORE.webp"),
  },
  SUPERMARKET: {
    source: require("./art/cardBgSource/SUPERMARKET.webp"),
  },
  MALL: {
    source: require("./art/cardBgSource/MALL.webp"),
  },
  DEPARTMENT_STORE: {
    source: require("./art/cardBgSource/DEPARTMENT_STORE.webp"),
  },
  GAS_STATION: {
    source: require("./art/cardBgSource/GAS_STATION.webp"),
  },
  PRIVATE: {
    source: require("./art/cardBgSource/PRIVATE.webp"),
  },
  NOTI_PIN: {
    source: require("./art/cardBgSource/NOTI_PIN.webp"),
  },
  NOTI_BELL: {
    source: require("./art/cardBgSource/NOTI_BELL.webp"),
  },
} as const;
export type CardBgKey = keyof typeof CARD_BG_ART;

// toilet_type la string tu BE (OSM/GG/...): loai la mang ve PUBLIC.
export function placeCardBgKey(kind: string | null | undefined): CardBgKey {
  switch (kind) {
    case "CONVENIENCE_STORE":
    case "SUPERMARKET":
    case "MALL":
    case "DEPARTMENT_STORE":
    case "GAS_STATION":
    case "PRIVATE":
      return kind;
    case "PUBLIC":
    default:
      return "PUBLIC";
  }
}
