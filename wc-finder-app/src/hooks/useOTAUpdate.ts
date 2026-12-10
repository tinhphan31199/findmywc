import { useEffect } from "react";
import * as Updates from "expo-updates";

/**
 * OTA update (EAS Update): kiểm tra 1 lần khi mở app, tải nền cho
 * lần mở sau — không reload giữa phiên (tránh mất thao tác dở dang).
 * Fail-soft mọi trường hợp:
 * - dev / chưa cấu hình updates.url -> bỏ qua.
 * - offline / lỗi mạng -> giữ bản cache cũ.
 */
export function useOTAUpdate(): void {
  useEffect(() => {
    (async () => {
      try {
        if (__DEV__) return;
        if (!Updates.isEnabled) return;
        const check = await Updates.checkForUpdateAsync();
        if (!check.isAvailable) return;
        // Chỉ tải về; expo-updates áp dụng bản đã tải ở lần khởi động kế tiếp.
        await Updates.fetchUpdateAsync();
      } catch (e) {
        if (__DEV__) console.log("[ota] skip:", e);
      }
    })();
  }, []);
}
