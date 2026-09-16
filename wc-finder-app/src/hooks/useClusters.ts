import { useMemo } from "react";
import Supercluster from "supercluster";
import type { Region } from "react-native-maps";
import type { NearbyToilet } from "../types";

export interface ClusterPoint {
  type: "Feature";
  properties: { cluster?: false; toilet: NearbyToilet };
  geometry: { type: "Point"; coordinates: [number, number] };
}

export type ClusterItem =
  | { kind: "cluster"; id: number; latitude: number; longitude: number; count: number }
  | { kind: "pin"; toilet: NearbyToilet };

// latitudeDelta -> zoom Google Maps (xấp xỉ, đủ cho clustering).
export function regionToZoom(region: Region): number {
  const delta = Math.max(region.longitudeDelta, region.latitudeDelta * 1.5, 0.0001);
  const zoom = Math.round(Math.log2(360 / delta));
  return Math.min(20, Math.max(2, zoom));
}

function bboxOf(region: Region): [number, number, number, number] {
  return [
    region.longitude - region.longitudeDelta / 2,
    region.latitude - region.latitudeDelta / 2,
    region.longitude + region.longitudeDelta / 2,
    region.latitude + region.latitudeDelta / 2,
  ];
}

/**
 * Gom pins gần nhau thành cluster bằng supercluster (JS-only, giữ nguyên MapView).
 * - index memo theo pins; clusters memo theo region.
 * - Bấm cluster -> getExpansionZoom để zoom tới mức tách cụm.
 */
export function useClusters(pins: NearbyToilet[], region: Region | null) {
  const index = useMemo(() => {
    const sc = new Supercluster({ radius: 56, maxZoom: 17, minZoom: 2 });
    const points: ClusterPoint[] = pins.map((t) => ({
      type: "Feature",
      properties: { toilet: t },
      geometry: { type: "Point", coordinates: [t.longitude, t.latitude] },
    }));
    sc.load(points);
    return sc;
  }, [pins]);

  const clusters: ClusterItem[] = useMemo(() => {
    if (!region) return pins.map((toilet) => ({ kind: "pin", toilet }) as ClusterItem);
    const zoom = regionToZoom(region);
    const raw = index.getClusters(bboxOf(region), zoom);
    return raw.map((f) => {
      const props = f.properties as { cluster?: boolean; cluster_id?: number; point_count?: number };
      if (props.cluster === true) {
        const [longitude, latitude] = f.geometry.coordinates as [number, number];
        return {
          kind: "cluster",
          id: props.cluster_id as number,
          latitude,
          longitude,
          count: props.point_count ?? 2,
        } as ClusterItem;
      }
      const pf = f as unknown as ClusterPoint;
      return { kind: "pin", toilet: pf.properties.toilet } as ClusterItem;
    });
  }, [index, region, pins]);

  const getExpansionZoom = (clusterId: number): number => {
    try {
      return Math.min(index.getClusterExpansionZoom(clusterId), 19);
    } catch {
      return 16;
    }
  };

  return { clusters, getExpansionZoom };
}
