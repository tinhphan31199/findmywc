import { create } from "zustand";
import { type Notice } from "../data/mock";

interface NotificationsState {
  // Nguồn sự thật duy nhất cho thông báo thật (server/push sau này):
  // màn hình Thông báo + badge tab đọc/ghi qua store này. Toast/dialog
  // KHÔNG ghi vào đây — chúng là phản hồi tạm thời, không phải tin nhắn.
  items: Notice[];
  // Đẩy 1 thông báo mới lên đầu list (tối đa 50).
  notify: (title: string, body?: string, kind?: Notice["kind"], toiletId?: string) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  remove: (id: string) => void;
  clear: () => void;
}

let seq = 0;

export const useNotifications = create<NotificationsState>((set) => ({
  items: [],
  notify: (title, body, kind = "bell", toiletId) => {
    seq += 1;
    const item: Notice = {
      id: `live-${Date.now()}-${seq}`,
      title,
      body: body ?? title,
      time: "Vừa xong",
      kind,
      unread: true,
      toiletId,
    };
    set((s) => ({ items: [item, ...s.items].slice(0, 50) }));
  },
  markRead: (id) =>
    set((s) => ({
      items: s.items.map((n) => (n.id === id ? { ...n, unread: false } : n)),
    })),
  markAllRead: () =>
    set((s) => ({ items: s.items.map((n) => ({ ...n, unread: false })) })),
  remove: (id) => set((s) => ({ items: s.items.filter((n) => n.id !== id) })),
  clear: () => set({ items: [] }),
}));

// Số thông báo chưa đọc cho badge tab bottom nav.
export const useUnreadCount = () =>
  useNotifications((s) => s.items.reduce((n, i) => n + (i.unread ? 1 : 0), 0));
