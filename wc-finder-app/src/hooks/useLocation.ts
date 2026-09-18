import { useEffect, useRef, useState } from "react";
import * as Location from "expo-location";
import type { LocationSubscription } from "expo-location";
import { useMapStore } from "../stores/mapStore";

// Spec section 21 states.
export type LocationState =
  | "LOADING"
  | "GRANTED"
  | "DENIED"
  | "DISABLED"
  | "ERROR";

const HCMC = { latitude: 10.7769, longitude: 106.7009 };

// getCurrentPositionAsync không có timeout và có thể treo vĩnh viễn
// (emulator chưa set location / GPS yếu) -> race 10s rồi fallback HCMC
// để map luôn hiện, không kẹt màn hình loading.
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    p,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

export function useLocation() {
  const [state, setState] = useState<LocationState>("LOADING");
  const setUserLocation = useMapStore((s) => s.setUserLocation);
  const setCenter = useMapStore((s) => s.setCenter);
  const watchRef = useRef<LocationSubscription | null>(null);

  useEffect(() => {
    let done = false;
    // Lưới an toàn tuyệt đối: bất kỳ bước nào treo (kể cả native
    // hasServicesEnabled/requestPermissions trên máy lạ) thì sau 15s
    // vẫn vào map ở HCMC, không bao giờ kẹt màn hình loading.
    const hardTimer = setTimeout(() => {
      if (done) return;
      done = true;
      setCenter(HCMC);
      setState("ERROR");
    }, 15000);
    (async () => {
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!enabled) {
          done = true;
          clearTimeout(hardTimer);
          setCenter(HCMC);
          setState("DISABLED");
          return;
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          done = true;
          clearTimeout(hardTimer);
          setCenter(HCMC);
          setState("DENIED");
          return;
        }
        // Vị trí cache trước cho nhanh, rồi mới lấy GPS tươi (10s timeout).
        const cached = await withTimeout(
          Location.getLastKnownPositionAsync(),
          3000,
        ).catch(() => null);
        const fresh = await withTimeout(
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          }),
          10000,
        ).catch(() => null);
        const pos = fresh ?? cached;
        if (!pos) {
          // GPS treo/không có: vẫn cho vào map ở HCMC để dùng được.
          done = true;
          clearTimeout(hardTimer);
          setCenter(HCMC);
          setState("ERROR");
          return;
        }
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        setUserLocation(coords);
        setCenter(coords);
        setState("GRANTED");
        done = true;
        clearTimeout(hardTimer);        // Specbuild §4: theo dõi dịch chuyển >75m để cập nhật chấm GPS
        // + lộ trình đi bộ. Chỉ set userLocation (không set center) nên
        // không trigger fetch nearby — map không giật khi đang đi bộ.
        try {
          const sub = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.Balanced,
              distanceInterval: 75,
            },
            (p) =>
              setUserLocation({
                latitude: p.coords.latitude,
                longitude: p.coords.longitude,
              }),
          );
          watchRef.current = sub;
        } catch {
          // Thiết bị không hỗ trợ watch: giữ vị trí 1 lần, app vẫn dùng được.
        }
      } catch {
        done = true;
        clearTimeout(hardTimer);
        setCenter(HCMC);
        setState("ERROR");
      }
    })();
    return () => {
      clearTimeout(hardTimer);
      watchRef.current?.remove();
      watchRef.current = null;
    };
  }, [setCenter, setUserLocation]);

  return state;
}
