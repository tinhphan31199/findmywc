import { create } from "zustand";
import { useNotifications } from "./notifications";

interface ToastAction {
  label: string;
  onPress: () => void;
}

interface ToastState {
  message: string | null;
  action: ToastAction | null;
  seq: number;
  show: (message: string, action?: ToastAction) => void;
  hide: () => void;
}

let timer: ReturnType<typeof setTimeout> | null = null;

// Toast nổi trên tab bar, tự ẩn sau 3s (có action thì 5s để kịp bấm).
export const useToast = create<ToastState>((set) => ({
  message: null,
  action: null,
  seq: 0,
  show: (message, action) => {
    if (timer) clearTimeout(timer);
    set((s) => ({ message, action: action ?? null, seq: s.seq + 1 }));
    timer = setTimeout(
      () => set({ message: null, action: null }),
      action ? 5000 : 3000,
    );
    // Mọi toast đều lưu vào trung tâm thông báo để hiển thị trong NotiList.
    try {
      useNotifications.getState().notify(message, message, "bell");
    } catch {
      // fail-soft: toast vẫn hiện dù store noti chưa sẵn sàng
    }
  },
  hide: () => {
    if (timer) clearTimeout(timer);
    set({ message: null, action: null });
  },
}));
