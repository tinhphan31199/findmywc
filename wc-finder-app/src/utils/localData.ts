import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useAvatar } from "../stores/avatar";
import { useFavorites } from "../stores/favorites";
import { useHistory } from "../stores/history";
import { useNotifications } from "../stores/notifications";
import { useOffline } from "../stores/offline";
import { useSettings } from "../stores/settings";
import { useMapStore } from "../stores/mapStore";

// Xoá dữ liệu app lưu trên máy: yêu thích + lịch sử + avatar + hộp thư thông báo
// (mọi tài khoản), cài đặt, cache WC ngoại tuyến và bộ nhớ đệm ảnh. Giữ
// đăng nhập (session/token) — xoá tài khoản là thao tác riêng.
export async function clearLocalData(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  const ours = keys.filter(
    (k) =>
      k.startsWith("wc_favorites") ||
      k.startsWith("wc_history") ||
      k.startsWith("wc_avatar") ||
      k.startsWith("wc_notifications") ||
      k.startsWith("wc_offline") ||
      k === "wc_settings",
  );
  if (ours.length) await AsyncStorage.multiRemove(ours);

  useFavorites.setState({
    items: [],
    ids: new Set<string>(),
    loaded: true,
    pending: {},
    initialized: false,
    syncState: "idle",
    lastSyncedAt: null,
    syncError: null,
  });
  useHistory.setState({ items: [], loaded: true });
  useAvatar.getState().reset();
  useNotifications.setState({ items: [], hydrated: true });
  useSettings.setState({
    push: true,
    suggest: false,
    distanceUnit: "auto",
    defaultRadius: 2000,
  });
  useMapStore.getState().resetFilters(2000);
  await useOffline.getState().clearOffline();

  // Cache ảnh có thể không hỗ trợ trên một số nền tảng -> fail-soft.
  try {
    await Promise.all([Image.clearMemoryCache(), Image.clearDiskCache()]);
  } catch {
    // bỏ qua
  }
}
