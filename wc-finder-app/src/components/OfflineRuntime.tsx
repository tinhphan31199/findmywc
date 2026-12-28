import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { startConnectivityMonitor } from "../services/connectivityMonitor";
import { syncFavorites } from "../services/favoriteSync";
import { ensureUserSession } from "../services/session";
import { useConnectivity } from "../stores/connectivity";
import { useFavorites } from "../stores/favorites";
import { useMapStore } from "../stores/mapStore";
import { useOffline } from "../stores/offline";
import { useSession } from "../stores/session";

// Nhịp tim phiên đăng nhập: cập nhật last_seen_at cho admin và phát hiện
// phiên bị tắt (heartbeat 401 -> refresh thất bại -> listener hết phiên).
const SESSION_HEARTBEAT_MS = 60_000;

// Chạy nền: nạp cache ngoại tuyến, theo dõi kết nối và tự đồng bộ yêu thích
// khi có mạng trở lại hoặc khi hàng đợi thay đổi.
export function OfflineRuntime() {
  const queryClient = useQueryClient();
  const online = useConnectivity((s) => s.online);
  const reconnectSeq = useConnectivity((s) => s.reconnectSeq);
  const sessionLoaded = useSession((s) => s.loaded);
  const signedIn = useSession((s) => s.signedIn);
  const userId = useSession((s) => s.userId);
  const favoritesLoaded = useFavorites((s) => s.loaded);
  const favoritesAccountId = useFavorites((s) => s.accountId);
  const pendingKey = useFavorites((s) =>
    Object.keys(s.pending).sort().join("|"),
  );
  const [appActive, setAppActive] = useState(
    AppState.currentState === "active",
  );
  const [foregroundSeq, setForegroundSeq] = useState(0);
  const hydratedRef = useRef(false);
  const heartbeatInFlightRef = useRef(false);
  const sessionEnsuredForRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      void useOffline.getState().ensureHydrated();
    }
    return startConnectivityMonitor();
  }, []);

  useEffect(() => {
    if (reconnectSeq === 0) return;
    void queryClient.invalidateQueries({ queryKey: ["nearby"] });
    void queryClient.invalidateQueries({ queryKey: ["toilet"] });
  }, [reconnectSeq, queryClient]);

  useEffect(() => {
    if (!signedIn || !userId) sessionEnsuredForRef.current = null;
  }, [signedIn, userId]);

  useEffect(() => {
    const reportBackground = () => {
      const session = useSession.getState();
      if (!session.loaded || !session.signedIn || !session.userId) return;
      if (!useConnectivity.getState().online) return;
      void api
        .post("/auth/session/heartbeat", { in_app: false }, true)
        .catch(() => {
          // Lỗi mạng/5xx tạm thời: bỏ qua, admin có ngưỡng last_seen dự phòng.
        });
    };
    const sub = AppState.addEventListener("change", (state) => {
      const active = state === "active";
      setAppActive(active);
      if (active) {
        setForegroundSeq((n) => n + 1);
      } else if (state === "background") {
        reportBackground();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!sessionLoaded || !signedIn || !userId || !online) return;
    if (sessionEnsuredForRef.current === userId) return;
    let cancelled = false;
    void ensureUserSession()
      .then(() => {
        if (!cancelled) sessionEnsuredForRef.current = userId;
      })
      .catch(() => {
        // 401 do phiên bị thu hồi đã được api.ts xử lý; lỗi mạng/5xx sẽ
        // thử lại khi có mạng trở lại hoặc app quay lại foreground.
      });
    return () => {
      cancelled = true;
    };
  }, [sessionLoaded, signedIn, userId, online, reconnectSeq, foregroundSeq]);

  useEffect(() => {
    if (!sessionLoaded || !signedIn || !userId || !online || !appActive) return;
    let cancelled = false;
    const beat = async () => {
      if (cancelled || heartbeatInFlightRef.current) return;
      if (AppState.currentState !== "active") return;
      heartbeatInFlightRef.current = true;
      try {
        await api.post("/auth/session/heartbeat", { in_app: true }, true);
      } catch {
        // Lỗi mạng/5xx tạm thời: bỏ qua. 401 do bị đá/hết phiên đã được
        // api.ts refresh + sessionExpiredListener xử lý.
      } finally {
        heartbeatInFlightRef.current = false;
      }
    };
    void beat();
    const timer = setInterval(() => {
      void beat();
    }, SESSION_HEARTBEAT_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    sessionLoaded,
    signedIn,
    userId,
    online,
    reconnectSeq,
    foregroundSeq,
    appActive,
  ]);

  useEffect(() => {
    if (!sessionLoaded || !signedIn || !userId) return;
    if (!favoritesLoaded || favoritesAccountId !== userId) return;
    if (!online) return;
    const map = useMapStore.getState();
    void syncFavorites(userId, map.userLocation ?? map.center);
  }, [
    sessionLoaded,
    signedIn,
    userId,
    favoritesLoaded,
    favoritesAccountId,
    pendingKey,
    online,
    reconnectSeq,
    foregroundSeq,
  ]);

  return null;
}
