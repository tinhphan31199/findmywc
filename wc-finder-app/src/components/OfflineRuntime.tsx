import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { startConnectivityMonitor } from "../services/connectivityMonitor";
import { syncFavorites } from "../services/favoriteSync";
import { useConnectivity } from "../stores/connectivity";
import { useFavorites } from "../stores/favorites";
import { useMapStore } from "../stores/mapStore";
import { useOffline } from "../stores/offline";
import { useSession } from "../stores/session";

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
  const [foregroundSeq, setForegroundSeq] = useState(0);
  const hydratedRef = useRef(false);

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
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setForegroundSeq((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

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
