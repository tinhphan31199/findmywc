import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchRouteTraffic, type TrafficLevel } from "../services/traffic";
import type { LatLng } from "../services/directions";
import { colors } from "../theme";

const MAX_CHUNKS = 11;
const TARGET_CHUNK_M = 250;

export interface ColoredRouteChunk {
  coords: LatLng[];
  level: TrafficLevel | null;
}

export interface RouteTrafficData {
  chunks: ColoredRouteChunk[];
  /** Tổng ETA theo giao thông hiện tại (giây), null nếu Google không trả. */
  etaSeconds: number | null;
  distanceMeters: number | null;
}

// Màu nét vẽ cho 1 khúc: xanh thoáng / cam đông xe / đỏ ùn tắc;
// chưa có dữ liệu thì giữ màu teal mặc định của tuyến.
export function trafficLevelColor(level: TrafficLevel | null): string {
  if (level === "smooth") return colors.ok;
  if (level === "slow") return colors.star;
  if (level === "jam") return colors.closed;
  return colors.primary;
}

// Chia polyline tuyến thành ≤11 khúc ~250m theo khoảng cách dồn dọc tuyến.
// Khúc kề nhau dùng chung đỉnh biên để các nét màu nối liền.
function splitRoute(coords: LatLng[]): {
  anchors: LatLng[];
  chunks: LatLng[][];
} {
  if (coords.length < 2) return { anchors: [], chunks: [] };
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    const dx =
      (coords[i].longitude - coords[i - 1].longitude) *
      111320 *
      Math.cos((coords[i].latitude * Math.PI) / 180);
    const dy = (coords[i].latitude - coords[i - 1].latitude) * 110540;
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  const total = cum[cum.length - 1];
  const n = Math.max(
    1,
    Math.min(MAX_CHUNKS, Math.ceil(total / TARGET_CHUNK_M), coords.length - 1),
  );
  const idxs: number[] = [0];
  for (let k = 1; k <= n; k++) {
    const target = (total * k) / n;
    let idx = idxs[idxs.length - 1] + 1;
    while (idx < coords.length - 1 && cum[idx] < target) idx++;
    if (idx > idxs[idxs.length - 1]) idxs.push(idx);
  }
  if (idxs.length < 2) return { anchors: [], chunks: [] };
  const anchors = idxs.map((i) => coords[i]);
  const chunks = idxs
    .slice(0, -1)
    .map((from, k) => coords.slice(from, idxs[k + 1] + 1));
  return { anchors, chunks };
}

// Tuyến đang vẽ tô màu từng khúc theo giao thông (Google qua server).
// null = chưa có dữ liệu -> giữ polyline 1 màu mặc định.
export function useRouteTraffic(
  coords: LatLng[] | null | undefined,
): RouteTrafficData | null {
  const split = useMemo(
    () => (coords && coords.length >= 2 ? splitRoute(coords) : null),
    [coords],
  );
  const key = split
    ? split.anchors
        .map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`)
        .join(";")
    : "";
  const query = useQuery({
    queryKey: ["routeTraffic", key],
    queryFn: () => fetchRouteTraffic(split!.anchors),
    enabled: !!split && split.anchors.length >= 2,
    staleTime: 60_000,
    retry: false,
  });
  return useMemo(() => {
    if (!split || !query.data || query.data.length !== split.chunks.length) {
      return null;
    }
    const legs = query.data;
    let eta = 0;
    let dist = 0;
    let hasEta = false;
    let hasDist = false;
    for (const l of legs) {
      if (l.etaSeconds != null) {
        eta += l.etaSeconds;
        hasEta = true;
      }
      if (l.distanceMeters != null) {
        dist += l.distanceMeters;
        hasDist = true;
      }
    }
    return {
      chunks: split.chunks.map((c, i) => ({ coords: c, level: legs[i].level })),
      etaSeconds: hasEta ? eta : null,
      distanceMeters: hasDist ? dist : null,
    };
  }, [split, query.data]);
}
