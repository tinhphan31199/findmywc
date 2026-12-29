// Trạng thái Gemini Nano trên thiết bị. Spec §6: không lưu READY vĩnh viễn —
// store chỉ giữ in-memory, làm mới khi app khởi động, khi mở AI Search và khi
// app quay lại foreground.
import { create } from "zustand";
import {
  checkDeviceAI,
  NOT_READY_MESSAGE,
  type DeviceAIStatus,
} from "../services/DeviceAIService";

export interface DeviceAIState {
  status: DeviceAIStatus;
  supported: boolean;
  available: boolean;
  message: string;
  /** Số ms từ lần kiểm tra gần nhất; null = chưa kiểm tra xong lần nào. */
  checkedAt: number | null;
  refreshing: boolean;
  refresh: (recheck?: boolean) => Promise<void>;
  /**
   * Inference thất bại: kiểm tra lại SDK và khoá AI nếu model không còn
   * AVAILABLE (spec §6.4, §7).
   */
  reportInferenceFailure: (message?: string) => Promise<void>;
}

let inFlight: Promise<void> | null = null;

export const useDeviceAI = create<DeviceAIState>((set, get) => ({
  status: "CHECKING",
  supported: false,
  available: false,
  message: "Đang kiểm tra AI trên thiết bị...",
  checkedAt: null,
  refreshing: false,
  refresh: (recheck = false) => {
    if (inFlight) return inFlight;
    set({ refreshing: true });
    inFlight = (async () => {
      try {
        const result = await checkDeviceAI(recheck);
        set({
          status: result.status,
          supported: result.supported,
          available: result.available,
          message: result.message,
          checkedAt: Date.now(),
        });
      } finally {
        set({ refreshing: false });
        inFlight = null;
      }
    })();
    return inFlight;
  },
  reportInferenceFailure: async (message) => {
    set({ status: "CHECKING", message: message ?? NOT_READY_MESSAGE });
    await get().refresh(true);
  },
}));

export function isAiSearchReady(state: DeviceAIState): boolean {
  return state.status === "READY" && state.available === true;
}
