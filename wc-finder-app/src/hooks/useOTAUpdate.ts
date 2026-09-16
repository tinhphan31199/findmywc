import { useEffect } from "react";
import * as Updates from "expo-updates";

/**
 * OTA update (EAS Update): kiểm tra 1 lần khi mở app, tải nền và
 * reload để áp dụng. Fail-soft mọi trường hợp:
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
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } catch (e) {
        if (__DEV__) console.log("[ota] skip:", e);
      }
    })();
  }, []);
}
