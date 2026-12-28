import { create } from "zustand";

export interface NotiAction {
  label: string;
  // Nút hủy: chữ teal trên nền nhạt. Nút thường: nền teal đậm.
  // Nút nguy hiểm (Xóa/Đăng xuất): nền đỏ.
  style?: "default" | "cancel" | "danger";
  onPress?: () => void;
}

// Icon đầu thẻ dialog, chọn theo ngữ cảnh (âm lịch đăng nhập yêu thích
// khác với thông báo/điểm check-in — trước đây luôn là chuông).
export type DialogIcon = "bell" | "heart" | "clock" | "plus" | "gear" | "shield";

interface NotiDialogState {
  visible: boolean;
  title: string;
  body?: string;
  icon: DialogIcon;
  actions: NotiAction[];
  // Mở popup thay Alert.alert có nút bấm.
  show: (opts: {
    title: string;
    body?: string;
    actions: NotiAction[];
    icon?: DialogIcon;
  }) => void;
  hide: () => void;
  press: (index: number) => void;
}

// Popup xác nhận dùng chung toàn app (thay Alert.alert nhiều nút),
// style thẻ trắng + tile icon cùng họ với component Noti.
export const useNotiDialog = create<NotiDialogState>((set, get) => ({
  visible: false,
  title: "",
  body: undefined,
  icon: "bell",
  actions: [],
  // Popup là phản hồi tạm thời của UI, không phải sự kiện trong hộp thư.
  // Mirror vào notifications sẽ đẩy "Cần đăng nhập"... vào NotiList và
  // tăng badge chưa đọc mỗi lần khách bấm vào tab bị chặn.
  show: ({ title, body, actions, icon }) => {
    set({ visible: true, title, body, actions, icon: icon ?? "bell" });
  },
  hide: () =>
    set({ visible: false, title: "", body: undefined, icon: "bell", actions: [] }),
  press: (index) => {
    const action = get().actions[index];
    // Đóng dialog trước rồi mới chạy handler (tránh chồng popup,
    // handler có thể mở toast/dialog khác như "Đã xóa").
    get().hide();
    action?.onPress?.();
  },
}));
