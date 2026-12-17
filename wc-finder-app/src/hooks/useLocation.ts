import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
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
// Nhịp dò định vị bật/tắt giữa chừng khi app đang mở.
const SERVICES_POLL_MS = 4000;
// GPS yếu (ERROR) thử lấy lại vị trí thưa hơn, tránh gọi liên tục.
const ERROR_RETRY_MS = 30000;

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
  const setGpsOrigin = useMapStore((s) => s.setGpsOrigin);
  const watchRef = useRef<LocationSubscription | null>(null);
  // Ref của state để vòng poll đọc giá trị mới nhất mà không re-run effect.
  const stateRef = useRef<LocationState>("LOADING");
  // Chặn 2 lượt lấy vị trí chạy song song (poll trùng AppState...).
  const acquiringRef = useRef(false);
  const lastErrorRetryRef = useRef(0);

  useEffect(() => {
    let done = false;
    const switchState = (s: LocationState) => {
      stateRef.current = s;
      setState(s);
    };
    const stopWatch = () => {
      watchRef.current?.remove();
      watchRef.current = null;
    };
    // Chỉ cập nhật chấm GPS khi dịch chuyển >75m; điểm đi lộ trình/ETA đã
    // chốt riêng (gpsOrigin, snapshot lúc chọn WC) nên chấm chạy không
    // làm tuyến bị tính lại liên tục.
    const startWatch = async () => {
      if (watchRef.current) return;
      try {
        watchRef.current = await Location.watchPositionAsync(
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
      } catch {
        // Thiết bị không hỗ trợ watch: giữ vị trí 1 lần, app vẫn dùng được.
      }
    };
    let disposed = false;
    const markFresh = (
      fresh: { coords: { latitude: number; longitude: number } },
      hadFixAtStart: boolean,
      forceCenter: boolean,
      cachedCenter: { latitude: number; longitude: number } | null,
    ) => {
      const coords = {
        latitude: fresh.coords.latitude,
        longitude: fresh.coords.longitude,
      };
      setUserLocation(coords);
      const curCenter = useMapStore.getState().center;
      // Với cache-first: chỉ bay camera theo GPS tươi nếu user chưa kéo map
      // khỏi vị trí cache trong lúc chờ.
      const centerStillCached =
        cachedCenter != null &&
        curCenter != null &&
        Math.abs(curCenter.latitude - cachedCenter.latitude) < 1e-5 &&
        Math.abs(curCenter.longitude - cachedCenter.longitude) < 1e-5;
      if (
        forceCenter ||
        (!hadFixAtStart && (cachedCenter == null || centerStillCached))
      ) {
        setCenter(coords);
      }
      // Chốt fix phiên GPS từ vị trí TƯƠI (cache có thể cũ hàng km khi GPS
      // vừa bật lại). Lộ trình/ETA chỉ dùng mốc này, không bám chấm GPS
      // live — đang di chuyển không tính lại đường liên tục.
      if (!hadFixAtStart || forceCenter) setGpsOrigin(coords);
    };
    // Vị trí cache trả ngay (map hiện liền), GPS tươi cập nhật nền — không
    // chặn màn loading tới 10s chờ getCurrentPositionAsync.
    // forceCenter: dùng khi GPS vừa được bật lại sau tắt/mất quyền — luôn
    // kéo query center về vị trí thật để nearby tìm lại quanh GPS thay vì
    // giữ chỗ user đã kéo map tới lúc chưa có định vị.
    const acquire = async (forceCenter = false): Promise<boolean> => {
      const store = useMapStore.getState();
      const hadFix = store.userLocation != null;
      const cached = await withTimeout(
        Location.getLastKnownPositionAsync(),
        3000,
      ).catch(() => null);
      const fetchFresh = () =>
        withTimeout(
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          }),
          10000,
        ).catch(() => null);
      if (cached) {
        const cCoords = {
          latitude: cached.coords.latitude,
          longitude: cached.coords.longitude,
        };
        setUserLocation(cCoords);
        // Lần đầu có GPS thì bay camera tới; các lần sau chỉ cập nhật chấm.
        // forceCenter: bật lại GPS -> kéo cả query center về vị trí thật.
        if (!hadFix || forceCenter) setCenter(cCoords);
        void fetchFresh().then((fresh) => {
          if (!fresh || disposed) return;
          markFresh(fresh, hadFix, forceCenter, cCoords);
        });
        return true;
      }
      const fresh = await fetchFresh();
      if (!fresh) return false;
      markFresh(fresh, hadFix, forceCenter, null);
      return true;
    };

    // Lưới an toàn tuyệt đối: bất kỳ bước nào treo (kể cả native
    // hasServicesEnabled/requestPermissions trên máy lạ) thì sau 15s
    // vẫn vào map ở HCMC, không bao giờ kẹt màn hình loading.
    const hardTimer = setTimeout(() => {
      if (done) return;
      done = true;
      setCenter(HCMC);
      switchState("ERROR");
    }, 15000);
    (async () => {
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!enabled) {
          done = true;
          clearTimeout(hardTimer);
          setCenter(HCMC);
          switchState("DISABLED");
          return;
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          done = true;
          clearTimeout(hardTimer);
          setCenter(HCMC);
          switchState("DENIED");
          return;
        }
        const ok = await acquire();
        if (!ok) {
          // GPS treo/không có: vẫn cho vào map ở HCMC để dùng được.
          done = true;
          clearTimeout(hardTimer);
          setCenter(HCMC);
          switchState("ERROR");
          return;
        }
        switchState("GRANTED");
        done = true;
        clearTimeout(hardTimer);
        await startWatch();
      } catch {
        done = true;
        clearTimeout(hardTimer);
        setCenter(HCMC);
        switchState("ERROR");
      }
    })();

    // Tắt/bật định vị giữa chừng: poll nhẹ khi app mở + kiểm tra ngay khi
    // quay lại foreground (user vừa bật GPS từ cài đặt / quick settings).
    const checkServices = async () => {
      let enabled = true;
      try {
        enabled = await Location.hasServicesEnabledAsync();
      } catch {
        return;
      }
      const cur = stateRef.current;
      if (!enabled) {
        if (cur === "GRANTED" || cur === "ERROR") {
          stopWatch();
          switchState("DISABLED");
        }
        return;
      }
      if (cur !== "DISABLED" && cur !== "ERROR" && cur !== "DENIED") return;
      const nowMs = Date.now();
      if (cur === "ERROR" && nowMs - lastErrorRetryRef.current < ERROR_RETRY_MS) {
        return;
      }
      if (acquiringRef.current) return;
      acquiringRef.current = true;
      try {
        // DENIED: user có thể vừa cấp quyền trong cài đặt hệ thống rồi quay
        // về. Chỉ bật popup khi quyền còn 'undetermined' (iOS) để không hỏi
        // lặp; còn 'denied' thì chờ poll sau — user tự bật trong Settings.
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === "undetermined") {
          const asked = await Location.requestForegroundPermissionsAsync();
          if (asked.status !== "granted") {
            switchState("DENIED");
            return;
          }
        } else if (perm.status !== "granted") {
          // GPS đã bật nhưng quyền vẫn chưa cấp: chuyển sang DENIED để
          // banner mở đúng cài đặt app (thay vì cài đặt định vị).
          if (stateRef.current !== "DENIED") switchState("DENIED");
          return;
        }
        // forceCenter: GPS bật lại -> recenter query về vị trí thật.
        const ok = await acquire(true);
        if (!ok) return;
        switchState("GRANTED");
        await startWatch();
      } finally {
        acquiringRef.current = false;
        lastErrorRetryRef.current = Date.now();
      }
    };
    const pollTimer = setInterval(() => void checkServices(), SERVICES_POLL_MS);
    const appStateSub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      // Vừa từ cài đặt quay lại: thử lấy vị trí ngay, bỏ qua giãn cách 30s.
      lastErrorRetryRef.current = 0;
      void checkServices();
    });

    return () => {
      disposed = true;
      clearTimeout(hardTimer);
      clearInterval(pollTimer);
      appStateSub.remove();
      stopWatch();
    };
  }, [setCenter, setGpsOrigin, setUserLocation]);

  return state;
}
