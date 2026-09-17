import { create } from "zustand";
import { useNotifications } from "./notifications";

export interface NotiAction {
  label: string;
  // Nút hủy: chữ teal trên nền nhạt. Nút thường: nền teal đậm.
  // Nút nguy hiểm (Xóa/Đăng xuất): nền đỏ.
  style?: "default" | "cancel" | "danger";
  onPress?: () => void;
}

interface NotiDialogState {
  visible: boolean;
  title: string;
  body?: string;
  actions: NotiAction[];
  // Mở popup thay Alert.alert có nút bấm. Mọi popup đều lưu vào
  // trung tâm thông báo để hiển thị trong NotiList.
  show: (opts: { title: string; body?: string; actions: NotiAction[] }) => void;
  hide: () => void;
  press: (index: number) => void;
}

// Popup xác nhận dùng chung toàn app (thay Alert.alert nhiều nút),
// style thẻ trắng + tile icon cùng họ với component Noti.
export const useNotiDialog = create<NotiDialogState>((set, get) => ({
  visible: false,
  title: "",
  body: undefined,
  actions: [],
  show: ({ title, body, actions }) => {
    try {
      useNotifications.getState().notify(title, body ?? title, "bell");
    } catch {
      // fail-soft: dialog vẫn hiện dù store noti chưa sẵn sàng
    }
    set({ visible: true, title, body, actions });
  },
  hide: () => set({ visible: false, title: "", body: undefined, actions: [] }),
  press: (index) => {
    const action = get().actions[index];
    // Đóng dialog trước rồi mới chạy handler (tránh chồng popup,
    // handler có thể mở toast/dialog khác như "Đã xóa").
    get().hide();
    action?.onPress?.();
  },
}));
