import type { LocationObject } from "expo-location";
import type { LatLng, RouteResult, RouteStep } from "../services/directions";
import { distanceMeters } from "./distance";

export interface NavigationProgress {
  distanceAlong: number;
  distanceToRoute: number;
  remainingDistanceMeters: number;
  remainingSeconds: number;
  distanceToManeuver: number;
  nextStep: RouteStep | null;
  followingStep: RouteStep | null;
  heading: number;
  arrived: boolean;
  remainingCoords: LatLng[];
  traveledCoords: LatLng[];
}

export function bearingBetween(a: LatLng, b: LatLng): number {
  const radians = Math.PI / 180;
  const delta = (b.longitude - a.longitude) * radians;
  const aLat = a.latitude * radians;
  const bLat = b.latitude * radians;
  const y = Math.sin(delta) * Math.cos(bLat);
  const x = Math.cos(aLat) * Math.sin(bLat) - Math.sin(aLat) * Math.cos(bLat) * Math.cos(delta);
  return (Math.atan2(y, x) / radians + 360) % 360;
}

export function isUsableNavigationFix(position: LocationObject | null, now: number): boolean {
  return position != null && position.coords.accuracy != null &&
    position.coords.accuracy <= 50 && now - position.timestamp <= 15000;
}

export function shouldRecalculateRoute(
  distanceToRoute: number,
  accuracy: number,
  outsideCount: number,
  lastRecalculatedAt: number,
  now: number,
): boolean {
  return distanceToRoute > Math.max(60, accuracy * 2) && outsideCount >= 2 &&
    now - lastRecalculatedAt >= 15000;
}

export function getNavigationProgress(
  route: RouteResult,
  position: LatLng,
  previousDistance = 0,
): NavigationProgress | null {
  if (route.fallback || route.coords.length < 2) return null;
  const lengths = route.coords.slice(1).map((point, index) => distanceMeters(route.coords[index], point));
  const totalLength = lengths.reduce((sum, length) => sum + length, 0);
  let bestDistance = Infinity;
  let distanceAlong = 0;
  let segment = 0;
  let projection = route.coords[0];
  let traversed = 0;
  const scale = Math.cos(position.latitude * Math.PI / 180);
  const minimum = Math.max(0, previousDistance - 20);
  for (let index = 0; index < lengths.length; index++) {
    const a = route.coords[index];
    const b = route.coords[index + 1];
    const length = lengths[index];
    if (traversed + length < minimum) {
      traversed += length;
      continue;
    }
    const dx = (b.longitude - a.longitude) * scale;
    const dy = b.latitude - a.latitude;
    const px = (position.longitude - a.longitude) * scale;
    const py = position.latitude - a.latitude;
    const squared = dx * dx + dy * dy;
    const lower = length > 0 ? Math.max(0, (minimum - traversed) / length) : 0;
    const fraction = Math.min(1, Math.max(lower, squared > 0 ? (px * dx + py * dy) / squared : 0));
    const point = { latitude: a.latitude + fraction * dy, longitude: a.longitude + fraction * (b.longitude - a.longitude) };
    const distance = distanceMeters(position, point);
    if (distance < bestDistance) {
      bestDistance = distance;
      distanceAlong = traversed + fraction * length;
      segment = index;
      projection = point;
    }
    traversed += length;
  }
  const fraction = totalLength > 0 ? Math.min(1, distanceAlong / totalLength) : 1;
  const traveledMeters = route.distanceMeters * fraction;
  const remainingDistanceMeters = Math.max(0, route.distanceMeters - traveledMeters);
  let nextStep: RouteStep | null = null;
  let followingStep: RouteStep | null = null;
  let distanceToManeuver = remainingDistanceMeters;
  let stepDistance = 0;
  for (let index = 0; index < route.steps.length; index++) {
    const step = route.steps[index];
    if (step.maneuver.type !== "depart" && stepDistance >= traveledMeters - 10) {
      nextStep = step;
      distanceToManeuver = Math.max(0, stepDistance - traveledMeters);
      followingStep = route.steps.slice(index + 1).find((candidate) => candidate.maneuver.type !== "depart") ?? null;
      break;
    }
    stepDistance += step.distanceMeters;
  }
  const destination = route.coords[route.coords.length - 1];
  return {
    distanceAlong,
    distanceToRoute: bestDistance,
    remainingDistanceMeters,
    remainingSeconds: route.durationSeconds * (1 - fraction),
    distanceToManeuver,
    nextStep,
    followingStep,
    heading: bearingBetween(route.coords[segment], route.coords[segment + 1]),
    arrived: distanceMeters(position, destination) <= 25 && remainingDistanceMeters <= 50,
    traveledCoords: [...route.coords.slice(0, segment + 1), projection],
    remainingCoords: [projection, ...route.coords.slice(segment + 1)],
  };
}

export function describeManeuver(step: RouteStep | null): string {
  if (!step) return "Tiếp tục theo tuyến đường";
  const { type, modifier, exit } = step.maneuver;
  if (type === "arrive") return "Đến điểm đến";
  if (type === "roundabout" || type === "rotary") return exit ? `Vào vòng xuyến, ra lối thứ ${exit}` : "Vào vòng xuyến";
  if (type === "exit roundabout" || type === "exit rotary") return "Ra khỏi vòng xuyến";
  if (modifier === "uturn") return "Quay đầu";
  if (modifier === "slight left") return "Chếch trái";
  if (modifier === "slight right") return "Chếch phải";
  if (modifier === "sharp left") return "Rẽ ngoặt trái";
  if (modifier === "sharp right") return "Rẽ ngoặt phải";
  if (modifier === "left") return type === "fork" ? "Giữ bên trái" : "Rẽ trái";
  if (modifier === "right") return type === "fork" ? "Giữ bên phải" : "Rẽ phải";
  if (type === "merge") return "Nhập làn";
  return "Đi thẳng";
}

export function describeFollowingManeuver(step: RouteStep | null): string | null {
  if (!step) return null;
  const action = describeManeuver(step);
  const instruction = action.charAt(0).toLowerCase() + action.slice(1);
  const name = step.name.trim();
  return `Sau đó ${instruction}${name ? ` · ${name}` : ""}`;
}
