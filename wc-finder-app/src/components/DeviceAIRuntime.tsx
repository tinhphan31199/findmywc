import { useEffect } from "react";
import { AppState } from "react-native";
import { useDeviceAI } from "../stores/deviceAi";

// SPEC §6: READY không được lưu vĩnh viễn — Gemini Nano có thể đổi trạng thái
// giữa chừng (AICore tải xong model, người dùng tắt đồng bộ hoá, hết dung lượng).
// Chạy nền để kiểm tra lúc app khởi động và mỗi lần app về foreground.
export function DeviceAIRuntime() {
  const refresh = useDeviceAI((s) => s.refresh);

  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh(true);
    });
    return () => sub.remove();
  }, [refresh]);

  return null;
}
