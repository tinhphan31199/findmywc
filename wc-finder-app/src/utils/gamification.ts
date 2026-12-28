import type { ArtIconName } from "../assets/iconArtSource";

const GAMIFICATION_ICONS: Record<string, ArtIconName> = {
  sprout: "sprout",
  compass: "compass",
  shield: "shield",
  star: "star",
  trophy: "trophy",
  pin: "pin",
  check: "check",
  flag: "flag",
};

export function gamificationIcon(
  icon: string | null | undefined,
  fallback: ArtIconName = "star",
): ArtIconName {
  if (icon && GAMIFICATION_ICONS[icon]) return GAMIFICATION_ICONS[icon];
  return fallback;
}
