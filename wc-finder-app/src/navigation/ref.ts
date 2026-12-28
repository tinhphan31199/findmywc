import { createNavigationContainerRef } from "@react-navigation/native";
import type { RootStackParamList } from "./types";

// Ref điều hướng dùng ngoài React tree (vd: API phát hiện phiên hết hạn).
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

// Nếu phiên hết hạn trước khi NavigationContainer sẵn sàng (vd: ngay lúc
// khởi động trong load()), giữ lại để reset khi container onReady.
let pendingExpired: { email?: string } | null = null;

function resetToLoginExpired(email?: string): void {
  navigationRef.reset({
    index: 0,
    routes: [{ name: "Login", params: { reason: "expired", email } }],
  });
}

// Đá user về màn Login, xoá sạch stack để không back về màn cũ được.
export function kickToLoginExpired(email?: string): void {
  if (!navigationRef.isReady()) {
    pendingExpired = { email };
    return;
  }
  pendingExpired = null;
  resetToLoginExpired(email);
}

export function flushPendingLoginKick(): void {
  if (!navigationRef.isReady() || !pendingExpired) return;
  const { email } = pendingExpired;
  pendingExpired = null;
  resetToLoginExpired(email);
}
