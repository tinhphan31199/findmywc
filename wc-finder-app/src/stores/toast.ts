import { create } from "zustand";

interface ToastState {
  message: string | null;
  seq: number;
  show: (message: string) => void;
  hide: () => void;
}

let timer: ReturnType<typeof setTimeout> | null = null;

// Toast nhỏ giữa màn hình, tự ẩn sau 2s.
export const useToast = create<ToastState>((set) => ({
  message: null,
  seq: 0,
  show: (message) => {
    if (timer) clearTimeout(timer);
    set((s) => ({ message, seq: s.seq + 1 }));
    timer = setTimeout(() => set({ message: null }), 2000);
  },
  hide: () => {
    if (timer) clearTimeout(timer);
    set({ message: null });
  },
}));
