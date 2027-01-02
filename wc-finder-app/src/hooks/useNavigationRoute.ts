import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import * as Location from "expo-location";
import type { LatLng, RouteMode, RouteResult } from "../services/directions";
import { useMapStore } from "../stores/mapStore";
import { distanceMeters } from "../utils/distance";
import { getNavigationProgress, isUsableNavigationFix, shouldRecalculateRoute } from "../utils/navigationProgress";
import { useLocation } from "./useLocation";
import { useRoute } from "./useRoute";

export function useNavigationRoute(destination: LatLng | null, mode: RouteMode, focused: boolean) {
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [now, setNow] = useState(Date.now);
  const [started, setStarted] = useState(false);
  const [following, setFollowing] = useState(false);
  const [origin, setOrigin] = useState<LatLng | null>(null);
  const [lastRoute, setLastRoute] = useState<RouteResult | null>(null);
  const previousDistance = useRef(0);
  const outsideCount = useRef(0);
  const lastRecalculatedAt = useRef(0);
  const checkedFix = useRef<number | null>(null);
  const active = focused && foreground;
  const location = useLocation(active, { accuracy: Location.Accuracy.High, distanceInterval: 0, timeInterval: 1000 });
  const position = location.position;
  const gpsReady = active && location.state === "GRANTED" && isUsableNavigationFix(position, now);
  const manualOrigin = useMapStore((state) => state.routeStart);
  const trip = useRoute(origin ?? (!started ? manualOrigin : null), destination, mode);
  const route = started ? (trip.data && !trip.data.fallback ? trip.data : lastRoute) : trip.data;

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => {
    setStarted(false);
    setFollowing(false);
    setOrigin(null);
    setLastRoute(null);
    previousDistance.current = 0;
    outsideCount.current = 0;
    lastRecalculatedAt.current = 0;
    checkedFix.current = null;
  }, [destination?.latitude, destination?.longitude, mode]);
  useEffect(() => {
    if (gpsReady && position && !origin) {
      setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
    }
  }, [gpsReady, position, origin]);
  useEffect(() => {
    if (trip.data && !trip.data.fallback) {
      setLastRoute(trip.data);
      previousDistance.current = 0;
      outsideCount.current = 0;
    }
  }, [trip.data]);

  const progress = useMemo(() => {
    if (!route || !gpsReady || !position) return null;
    return getNavigationProgress(route, position.coords, started ? previousDistance.current : 0);
  }, [route, gpsReady, position, started]);
  useEffect(() => {
    if (!started || !gpsReady || !position || !progress || trip.isFetching) return;
    if (checkedFix.current === position.timestamp) return;
    checkedFix.current = position.timestamp;
    const accuracy = position.coords.accuracy!;
    if (progress.distanceToRoute <= Math.max(60, accuracy * 2)) {
      outsideCount.current = 0;
      previousDistance.current = progress.distanceAlong;
      return;
    }
    outsideCount.current += 1;
    const time = Date.now();
    if (!shouldRecalculateRoute(progress.distanceToRoute, accuracy, outsideCount.current, lastRecalculatedAt.current, time)) return;
    lastRecalculatedAt.current = time;
    outsideCount.current = 0;
    previousDistance.current = 0;
    setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
  }, [started, gpsReady, position, progress, trip.isFetching]);

  const start = useCallback(() => {
    if (!gpsReady || !position || !route || route.fallback || trip.isFetching) return false;
    if (origin && distanceMeters(origin, position.coords) > 35) {
      setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
    }
    previousDistance.current = 0;
    outsideCount.current = 0;
    checkedFix.current = null;
    setStarted(true);
    setFollowing(true);
    return true;
  }, [gpsReady, position, route, origin, trip.isFetching]);
  const stop = useCallback(() => {
    setStarted(false);
    setFollowing(false);
    outsideCount.current = 0;
    previousDistance.current = 0;
  }, []);
  const retry = useCallback(() => {
    if (gpsReady && position && origin && distanceMeters(origin, position.coords) > 10) {
      setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
    } else {
      void trip.refetch();
    }
  }, [gpsReady, position, origin, trip.refetch]);

  return {
    started, following, setFollowing, start, stop,
    gpsReady, position, progress, route, trip, retry,
    locationState: location.state,
    permanentlyDenied: location.permanentlyDenied ?? false,
    requestLocationAccess: location.requestAccess,
    rerouting: started && trip.isFetching,
  };
}
