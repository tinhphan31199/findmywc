import { create } from "zustand";

// Loại quyền để popup chọn icon + màu tile phù hợp ngữ cảnh.
export type PermissionDialogKind =
  | "location"
  | "gps"
  | "camera"
  | "library"
  | "microphone";

export interface PermissionDialogOptions {
  kind: PermissionDialogKind;
  kicker?: string;
  title: string;
  body: string;
  reasons?: string[];
  confirmLabel: string;
  cancelLabel?: string;
}

interface PermissionDialogState {
  visible: boolean;
  options: PermissionDialogOptions | null;
  resolve: ((agreed: boolean) => void) | null;
  answer: (agreed: boolean) => void;
}

// Popup xin quyền dùng chung toàn app (thay hộp thoại mặc định trước khi
// gọi hệ thống): card trắng + tile icon cùng họ NotiDialog, render 1 lần ở
// root cạnh Toast/NotiDialog.
export const usePermissionDialog = create<PermissionDialogState>((set, get) => ({
  visible: false,
  options: null,
  resolve: null,
  answer: (agreed) => {
    const resolve = get().resolve;
    set({ visible: false, options: null, resolve: null });
    resolve?.(agreed);
  },
}));

// Mở popup và chờ user chọn: true = đồng ý, false = "Để sau"/đóng popup.
export function askPermission(
  options: PermissionDialogOptions,
): Promise<boolean> {
  // Có popup cũ chưa trả lời thì coi như huỷ để caller cũ không bị treo.
  usePermissionDialog.getState().resolve?.(false);
  return new Promise((resolve) => {
    usePermissionDialog.setState({ visible: true, options, resolve });
  });
}
