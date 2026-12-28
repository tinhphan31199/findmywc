import { AppState } from "react-native";
import { healthCheck } from "./api";
import { useConnectivity } from "../stores/connectivity";

let cleanup: (() => void) | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let probing = false;

async function probe(force = false): Promise<void> {
  if (probing) return;
  const state = useConnectivity.getState();
  if (!force && state.online && state.checked) return;
  probing = true;
  try {
    await healthCheck(5000);
  } catch {
    // vẫn mất mạng -> giữ trạng thái offline và thử lại ở nhịp sau
  } finally {
    probing = false;
  }
}

export function startConnectivityMonitor(): () => void {
  if (cleanup) return cleanup;
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") void probe(true);
  });
  timer = setInterval(() => {
    if (AppState.currentState === "active") void probe();
  }, 15000);
  // Kiểm tra lần đầu lúc mở app để phát hiện ngoại tuyến ngay cả khi
  // chưa có request nào thất bại (vd mở app trong máy bay).
  void probe(true);
  (timer as unknown as { unref?: () => void }).unref?.();
  cleanup = () => {
    sub.remove();
    if (timer) clearInterval(timer);
    timer = null;
    cleanup = null;
  };
  return cleanup;
}
