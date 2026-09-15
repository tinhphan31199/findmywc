import { useEffect, useState } from "react";
import * as Location from "expo-location";
import { useMapStore } from "../stores/mapStore";

// Spec section 21 states.
export type LocationState =
  | "LOADING"
  | "GRANTED"
  | "DENIED"
  | "DISABLED"
  | "ERROR";

const HCMC = { latitude: 10.7769, longitude: 106.7009 };

export function useLocation() {
  const [state, setState] = useState<LocationState>("LOADING");
  const setUserLocation = useMapStore((s) => s.setUserLocation);
  const setCenter = useMapStore((s) => s.setCenter);

  useEffect(() => {
    (async () => {
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!enabled) {
          setCenter(HCMC);
          setState("DISABLED");
          return;
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          setCenter(HCMC);
          setState("DENIED");
          return;
        }
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        setUserLocation(coords);
        setCenter(coords);
        setState("GRANTED");
      } catch {
        setCenter(HCMC);
        setState("ERROR");
      }
    })();
  }, [setCenter, setUserLocation]);

  return state;
}
