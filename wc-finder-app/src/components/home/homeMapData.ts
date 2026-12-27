import type { FeatureCollection, Point } from "geojson";
import type { NearbyToilet } from "../../types";
import { distanceBubble, statusColor } from "../../utils/format";

export interface ToiletFeatureProperties {
  toiletId: string;
  icon: string;
  label: string;
  bubbleColor: string;
  textColor: string;
  statusColor: string;
}

export function buildToiletFeatures(toilets: NearbyToilet[]): FeatureCollection<Point, ToiletFeatureProperties> {
  return {
    type: "FeatureCollection",
    features: toilets.map((t) => {
      const bubble = distanceBubble(t.walking_minutes, t.distance_meters);
      return {
        type: "Feature",
        id: t.id,
        geometry: { type: "Point", coordinates: [t.longitude, t.latitude] },
        properties: {
          toiletId: t.id,
          icon: iconFor(t.toilet_type),
          label: bubble.label,
          bubbleColor: bubble.bg,
          textColor: bubble.fg,
          statusColor: statusColor(t),
        },
      };
    }),
  };
}

function iconFor(kind: string | null | undefined): string {
  switch ((kind ?? "").trim().toUpperCase()) {
    case "CONVENIENCE_STORE": return "store";
    case "SUPERMARKET": return "cart";
    case "MALL": return "mall";
    case "DEPARTMENT_STORE": return "dept";
    case "GAS_STATION": return "gas";
    case "PRIVATE": return "private";
    default: return "toilet";
  }
}
