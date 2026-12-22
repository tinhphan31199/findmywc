import { createNavigationContainerRef } from "@react-navigation/native";
import type { RootStackParamList } from "./types";

// Ref điều hướng dùng ngoài React tree (vd: API phát hiện phiên hết hạn).
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

// Đá user về màn Login, xoá sạch stack để không back về màn cũ được.
export function kickToLoginExpired(email?: string): void {
  if (!navigationRef.isReady()) return;
  navigationRef.reset({
    index: 0,
    routes: [{ name: "Login", params: { reason: "expired", email } }],
  });
}
