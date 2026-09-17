import { useToast } from "../stores/toast";

// Thông báo nhanh thay Alert.alert 1 nút: hiện toast giữa màn hình
// và tự lưu vào trung tâm thông báo (màn Thông báo + badge tab).
// Dùng: noti("Cần quyền camera", "Cho phép app dùng camera...")
export function noti(title: string, body?: string) {
  useToast.getState().show(body ? `${title}: ${body}` : title);
}
