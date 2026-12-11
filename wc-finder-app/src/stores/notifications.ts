import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { type Notice } from "../data/mock";
import { toiletApi } from "../services/toilets";
import { displayPlaceName } from "../utils/format";
import type { NearbyFilters } from "../types";

// Inbox thông báo: item lưu máy (AsyncStorage) để badge + danh sách không
// mất khi mở lại app. Nguồn thật hiện tại là feed "WC mới quanh bạn" kéo từ
// API nearby (pull-based, không cần push server); push FCM có thể bổ sung
// sau mà vẫn dùng chung store này.
const ITEMS_KEY = "wc_notifications_v1";
const SEEN_KEY = "wc_notifications_seen_toilets_v1";
const MAX_ITEMS = 50;
const FEED_RADIUS_M = 5000;
const FEED_LIMIT = 30;
const MAX_NEW_PER_SYNC = 10;

interface NotificationsState {
  items: Notice[];
  hydrated: boolean;
  load: () => Promise<void>;
  // Kéo danh sách WC quanh tâm bản đồ; toilet chưa từng thấy -> thông báo.
  syncNearbyToilets: (center: {
    latitude: number;
    longitude: number;
  }) => Promise<void>;
  notify: (
    title: string,
    body?: string,
    kind?: Notice["kind"],
    toiletId?: string,
  ) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  remove: (id: string) => void;
  clear: () => void;
}

let seq = 0;
let syncing = false;

function persistItems(items: Notice[]) {
  AsyncStorage.setItem(ITEMS_KEY, JSON.stringify(items)).catch(() => {});
}

export const useNotifications = create<NotificationsState>((set, get) => ({
  items: [],
  hydrated: false,

  load: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(ITEMS_KEY);
      const items: Notice[] = raw ? JSON.parse(raw) : [];
      set({ items: Array.isArray(items) ? items.slice(0, MAX_ITEMS) : [], hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },

  syncNearbyToilets: async (center) => {
    if (syncing) return;
    syncing = true;
    try {
      const filters: NearbyFilters = { radius: FEED_RADIUS_M, sort: "smart" };
      const res = await toiletApi.nearby(
        center.latitude,
        center.longitude,
        filters,
        FEED_LIMIT,
      );
      const seenRaw = await AsyncStorage.getItem(SEEN_KEY);
      const seen = new Set<string>(
        seenRaw ? (JSON.parse(seenRaw) as string[]) : [],
      );
      // Lần đầu chạy: chỉ ghi nhận các WC đang có, không đổ thông báo cũ.
      const firstRun = !seenRaw;
      const fresh = res.items.filter((t) => !seen.has(t.id));
      for (const t of res.items) seen.add(t.id);
      await AsyncStorage.setItem(
        SEEN_KEY,
        JSON.stringify([...seen].slice(-500)),
      ).catch(() => {});
      if (firstRun || fresh.length === 0) return;

      const now = Date.now();
      const newItems: Notice[] = fresh.slice(0, MAX_NEW_PER_SYNC).map((t) => ({
        id: `nearby-${t.id}`,
        title: "WC mới quanh bạn",
        body: displayPlaceName(t.name),
        time: "Vừa xong",
        createdAt: now,
        kind: "pin",
        unread: true,
        toiletId: t.id,
      }));
      set((s) => {
        const existing = new Set(s.items.map((n) => n.id));
        const merged = [
          ...newItems.filter((n) => !existing.has(n.id)),
          ...s.items,
        ].slice(0, MAX_ITEMS);
        persistItems(merged);
        return { items: merged };
      });
    } catch {
      // Lỗi mạng/BE: để lần mở sau thử lại, không chặn app.
    } finally {
      syncing = false;
    }
  },

  notify: (title, body, kind = "bell", toiletId) => {
    seq += 1;
    const item: Notice = {
      id: `live-${Date.now()}-${seq}`,
      title,
      body: body ?? title,
      time: "Vừa xong",
      createdAt: Date.now(),
      kind,
      unread: true,
      toiletId,
    };
    set((s) => {
      const items = [item, ...s.items].slice(0, MAX_ITEMS);
      persistItems(items);
      return { items };
    });
  },

  markRead: (id) =>
    set((s) => {
      const items = s.items.map((n) =>
        n.id === id ? { ...n, unread: false } : n,
      );
      persistItems(items);
      return { items };
    }),

  markAllRead: () =>
    set((s) => {
      const items = s.items.map((n) => ({ ...n, unread: false }));
      persistItems(items);
      return { items };
    }),

  remove: (id) =>
    set((s) => {
      const items = s.items.filter((n) => n.id !== id);
      persistItems(items);
      return { items };
    }),

  clear: () => {
    set({ items: [] });
    AsyncStorage.multiRemove([ITEMS_KEY, SEEN_KEY]).catch(() => {});
  },
}));

// Số thông báo chưa đọc cho badge tab bottom nav.
export const useUnreadCount = () =>
  useNotifications((s) => s.items.reduce((n, i) => n + (i.unread ? 1 : 0), 0));
