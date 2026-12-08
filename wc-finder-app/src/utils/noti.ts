import { useToast } from "../stores/toast";

// Thông báo nhanh thay Alert.alert 1 nút: hiện toast giữa màn hình.
// Toast chỉ là phản hồi tạm thời — KHÔNG lưu vào trung tâm thông báo.
// Dùng: noti("Cần quyền camera", "Cho phép app dùng camera...")
export function noti(title: string, body?: string) {
  useToast.getState().show(body ? `${title}: ${body}` : title);
}
