import { ArtIcon } from "./ArtIcon";
import type { PlaceKind } from "../utils/placeIcon";

// Art marker trên bản đồ = icon 3D kawaii (iconArtSource), cùng bộ với toàn app.
export function MarkerGlyph({
  kind,
  size = 24,
}: {
  kind: PlaceKind;
  size?: number;
}) {
  return <ArtIcon name={artFor(kind)} size={size} />;
}

// Icon WC 3D dùng cho pin focus / điểm đến (không gắn loại điểm cụ thể).
export function ToiletArt({ size = 24 }: { size?: number }) {
  return <ArtIcon name="toilet" size={size} />;
}

function artFor(kind: PlaceKind) {
  switch (kind) {
    case "CONVENIENCE_STORE":
      return "store";
    case "SUPERMARKET":
      return "cart";
    case "MALL":
      return "mall";
    case "DEPARTMENT_STORE":
      return "dept";
    case "GAS_STATION":
      return "gas";
    default:
      return "toilet";
  }
}
