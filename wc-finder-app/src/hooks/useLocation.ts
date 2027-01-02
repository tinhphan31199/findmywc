import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";
import * as Location from "expo-location";
import type { LocationSubscription } from "expo-location";
import { useMapStore } from "../stores/mapStore";
import { askPermission } from "../stores/permissionDialog";
import { openLocationSettings } from "../utils/permissions";

// Spec section 21 states.
export type LocationState =
  | "LOADING"
  | "GRANTED"
  | "DENIED"
  | "DISABLED"
  | "ERROR";

const HCMC = { latitude: 10.7769, longitude: 106.7009 };
// Nhịp dò định vị bật/tắt giữa chừng khi app đang mở.
const SERVICES_POLL_MS = 15000;
// GPS yếu (ERROR) thử lấy lại vị trí thưa hơn, tránh gọi liên tục.
const ERROR_RETRY_MS = 30000;

// Popup xin quyền vị trí theo UI app: hiện trước hộp thoại hệ thống để
// giải thích lý do; user đồng ý mới gọi requestForegroundPermissionsAsync.
const LOCATION_PRIMER = {
  kind: "location" as const,
  kicker: "QUYỀN VỊ TRÍ",
  title: "Bật vị trí để tìm WC gần bạn?",
  body: "Flushy cần vị trí của bạn để tìm WC sạch gần nhất và chỉ đường nhanh nhất.",
  reasons: [
    "Tìm WC gần nhất quanh bạn",
    "Tính khoảng cách & thời gian đi bộ",
  ],
  confirmLabel: "Cho phép vị trí",
  cancelLabel: "Để sau",
};
const LOCATION_DENIED = {
  kind: "location" as const,
  kicker: "QUYỀN VỊ TRÍ",
  title: "Chưa có quyền vị trí",
  body: "Quyền vị trí của Flushy đang tắt. Mở Cài đặt, chọn Vị trí và bật cho Flushy nhé.",
  confirmLabel: "Mở Cài đặt",
  cancelLabel: "Để sau",
};

// getCurrentPositionAsync không có timeout và có thể treo vĩnh viễn
// (emulator chưa set location / GPS yếu) -> race 10s rồi fallback HCMC
// để map luôn hiện, không kẹt màn hình loading.
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    p,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

export type LocationAccess = {
  state: LocationState;
  position: Location.LocationObject | null;
  // Quyền đã bị từ chối vĩnh viễn (canAskAgain = false): chỉ còn cách mở Cài đặt.
  permanentlyDenied: boolean;
  // User bấm "Bật vị trí" (banner) khi quyền chưa được cấp: popup của app
  // hỏi trước, đồng ý mới gọi hộp thoại hệ thống / mở Cài đặt.
  requestAccess: () => void;
};

export function useLocation(
  active = true,
  options: Pick<Location.LocationOptions, "accuracy" | "distanceInterval" | "timeInterval"> = {},
): LocationAccess {
  const accuracy = options.accuracy ?? Location.Accuracy.Balanced;
  const distanceInterval = options.distanceInterval ?? 75;
  const timeInterval = options.timeInterval;
  const [state, setState] = useState<LocationState>("LOADING");
  const [position, setPosition] = useState<Location.LocationObject | null>(null);
  const [permanentlyDenied, setPermanentlyDenied] = useState(false);
  const setUserLocation = useMapStore((s) => s.setUserLocation);
  const setCenter = useMapStore((s) => s.setCenter);
  const setGpsOrigin = useMapStore((s) => s.setGpsOrigin);
  const watchRef = useRef<LocationSubscription | null>(null);
  // Ref của state để vòng poll đọc giá trị mới nhất mà không re-run effect.
  const stateRef = useRef<LocationState>("LOADING");
  // Chặn 2 lượt lấy vị trí chạy song song (poll trùng AppState...).
  const acquiringRef = useRef(false);
  const lastErrorRetryRef = useRef(0);
  // Đang mở popup xin quyền mở Cài đặt: chặn bấm lặp.
  const promptingRef = useRef(false);
  const requestAccessRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let done = false;
    const switchState = (s: LocationState) => {
      if (disposed) return;
      stateRef.current = s;
      setState(s);
      if (s === "GRANTED") setPermanentlyDenied(false);
    };
    const stopWatch = () => {
      watchRef.current?.remove();
      watchRef.current = null;
    };
    // Chỉ cập nhật chấm GPS khi dịch chuyển >75m; điểm đi lộ trình/ETA đã
    // chốt riêng (gpsOrigin, snapshot lúc chọn WC) nên chấm chạy không
    // làm tuyến bị tính lại liên tục.
    const startWatch = async () => {
      if (watchRef.current || disposed) return;
      try {
        const subscription = await Location.watchPositionAsync(
          {
            accuracy,
            distanceInterval,
            ...(timeInterval != null ? { timeInterval } : {}),
          },
          (p) => {
            if (disposed) return;
            setPosition(p);
            setUserLocation({
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
            });
          },
        );
        if (disposed) subscription.remove();
        else watchRef.current = subscription;
      } catch {
        // Thiết bị không hỗ trợ watch: giữ vị trí 1 lần, app vẫn dùng được.
      }
    };
    const markFresh = (
      fresh: Location.LocationObject,
      hadFixAtStart: boolean,
      forceCenter: boolean,
      cachedCenter: { latitude: number; longitude: number } | null,
    ) => {
      setPosition(fresh);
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
      if (disposed) return false;
      const fetchFresh = () =>
        withTimeout(
          Location.getCurrentPositionAsync({ accuracy }),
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
      if (!fresh || disposed) return false;
      markFresh(fresh, hadFix, forceCenter, null);
      return true;
    };

    // Lưới an toàn tuyệt đối: bất kỳ bước native nào treo (hasServicesEnabled,
    // getForegroundPermissions...) thì sau 15s vẫn vào map ở HCMC. Popup xin
    // quyền của app do user quyết định nên tạm dừng lưới này khi đang mở.
    const finishBoot = (s: LocationState) => {
      if (disposed) return;
      done = true;
      if (hardTimer) clearTimeout(hardTimer);
      hardTimer = undefined;
      setCenter(HCMC);
      switchState(s);
    };
    let hardTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
      if (done) return;
      done = true;
      setCenter(HCMC);
      switchState("ERROR");
    }, 15000);

    const showDeniedSettings = async () => {
      const go = await askPermission(LOCATION_DENIED);
      if (go && !disposed) await Linking.openSettings().catch(() => {});
    };

    const resumeAfterGrant = async (): Promise<boolean> => {
      if (acquiringRef.current) return false;
      acquiringRef.current = true;
      try {
        const ok = await acquire(true);
        if (!ok || disposed) return false;
        switchState("GRANTED");
        await startWatch();
        return true;
      } finally {
        acquiringRef.current = false;
      }
    };

    const requestAccess = async () => {
      if (disposed || promptingRef.current) return;
      promptingRef.current = true;
      try {
        let enabled = true;
        try {
          enabled = await Location.hasServicesEnabledAsync();
        } catch {
          // để bước dưới tự xử lý
        }
        if (disposed) return;
        if (!enabled) {
          openLocationSettings();
          return;
        }
        const perm = await Location.getForegroundPermissionsAsync();
        if (disposed) return;
        if (perm.status === "granted") {
          // User vừa bật quyền trong Cài đặt: lấy vị trí ngay.
          setPermanentlyDenied(false);
          lastErrorRetryRef.current = 0;
          await resumeAfterGrant();
          return;
        }
        if (!perm.canAskAgain) {
          setPermanentlyDenied(true);
          await showDeniedSettings();
          return;
        }
        setPermanentlyDenied(false);
        // Chưa từng hỏi hoặc còn hỏi lại được: popup app trước, đồng ý mới
        // bật hộp thoại quyền của hệ thống.
        const agreed = await askPermission(LOCATION_PRIMER);
        if (!agreed || disposed) return;
        const asked = await Location.requestForegroundPermissionsAsync();
        if (disposed) return;
        if (asked.status !== "granted") {
          setPermanentlyDenied(asked.canAskAgain === false);
          if (!asked.canAskAgain) await showDeniedSettings();
          return;
        }
        lastErrorRetryRef.current = 0;
        await resumeAfterGrant();
      } catch {
        // lỗi native tạm thời: poll định kỳ sẽ tự thử lại
      } finally {
        promptingRef.current = false;
      }
    };
    requestAccessRef.current = () => void requestAccess();

    (async () => {
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (disposed) return;
        if (!enabled) {
          finishBoot("DISABLED");
          return;
        }
        const perm = await Location.getForegroundPermissionsAsync();
        if (disposed) return;
        if (perm.status !== "granted") {
          if (perm.status === "undetermined") {
            // Lần đầu hỏi quyền: popup của app trước, user đồng ý mới gọi
            // hộp thoại hệ thống (không tự bật dialog mặc định).
            done = true;
            if (hardTimer) clearTimeout(hardTimer);
            hardTimer = undefined;
            const agreed = await askPermission(LOCATION_PRIMER);
            if (disposed) return;
            if (!agreed) {
              setCenter(HCMC);
              switchState("DENIED");
              return;
            }
            const asked = await Location.requestForegroundPermissionsAsync();
            if (disposed) return;
            if (asked.status !== "granted") {
              setPermanentlyDenied(asked.canAskAgain === false);
              setCenter(HCMC);
              switchState("DENIED");
              if (!asked.canAskAgain) void showDeniedSettings();
              return;
            }
          } else {
            // Đã từ chối từ trước: vào map ngay kèm banner, không tự hỏi lại.
            setPermanentlyDenied(perm.canAskAgain === false);
            finishBoot("DENIED");
            return;
          }
        }
        const ok = await acquire();
        if (!ok) {
          // GPS treo/không có: vẫn cho vào map ở HCMC để dùng được.
          finishBoot("ERROR");
          return;
        }
        done = true;
        if (hardTimer) clearTimeout(hardTimer);
        hardTimer = undefined;
        switchState("GRANTED");
        await startWatch();
      } catch {
        finishBoot("ERROR");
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
      if (disposed) return;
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
      if (acquiringRef.current || promptingRef.current) return;
      acquiringRef.current = true;
      try {
        // Quyền chưa cấp thì KHÔNG tự gọi hộp thoại hệ thống (user chưa
        // đồng ý popup của app); chỉ tiếp tục khi quyền đã thực sự được
        // cấp, vd. user vừa bật trong Cài đặt rồi quay lại app.
        const perm = await Location.getForegroundPermissionsAsync();
        if (disposed) return;
        if (perm.status !== "granted") {
          setPermanentlyDenied(perm.canAskAgain === false);
          if (cur !== "DENIED") switchState("DENIED");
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
    const pollTimer = setInterval(() => {
      // App xuống nền thì ngừng dò GPS; quay lại foreground listener dưới
      // tự kiểm tra ngay nên không cần poll khi ẩn.
      if (AppState.currentState !== "active") return;
      void checkServices();
    }, SERVICES_POLL_MS);
    const appStateSub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      // Vừa từ cài đặt quay lại: thử lấy vị trí ngay, bỏ qua giãn cách 30s.
      lastErrorRetryRef.current = 0;
      void checkServices();
    });

    return () => {
      disposed = true;
      requestAccessRef.current = () => {};
      if (hardTimer) clearTimeout(hardTimer);
      clearInterval(pollTimer);
      appStateSub.remove();
      stopWatch();
    };
  }, [active, accuracy, distanceInterval, timeInterval, setCenter, setGpsOrigin, setUserLocation]);

  const requestAccess = useCallback(() => {
    requestAccessRef.current();
  }, []);

  return { state, position, permanentlyDenied, requestAccess };
}
