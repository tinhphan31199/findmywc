import { useNotiDialog } from "../stores/dialog";
import { useSession } from "../stores/session";

// Chặn các chức năng cần tài khoản (yêu thích / đánh giá / check-in...).
// - Đã login -> trả về true, caller cứ tiếp tục.
// - Khách -> hiện modal bắt đăng nhập, bấm "Đăng nhập" thì chạy goLogin
//   (caller truyền () => navigation.navigate("Login")), trả về false.
//
// Body nói lợi ích theo từng tính năng (không chung chung) để tăng convert.
function benefitFor(feature: string): string {
  if (feature.includes("yêu thích"))
    return "Lưu ❤ đồng bộ mọi thiết bị, đổi máy không mất. Đăng nhập ngay?";
  if (feature.includes("thông báo"))
    return "Nhận tin WC mới, đánh giá và cập nhật quanh bạn. Đăng nhập ngay?";
  if (feature.includes("lịch sử"))
    return "Xem lại mọi nơi đã tìm, đồng bộ mọi thiết bị. Đăng nhập ngay?";
  if (feature.includes("check-in") || feature.includes("đóng góp"))
    return "Điểm của bạn lên bản đồ cho cả cộng đồng, có streak điểm. Đăng nhập ngay?";
  if (feature.includes("đánh giá") || feature.includes("ảnh"))
    return "Đánh giá của bạn giúp cộng đồng tìm WC sạch hơn. Đăng nhập ngay?";
  if (feature.includes("cài đặt"))
    return "Đồng bộ cài đặt, radius và tùy chọn mọi thiết bị. Đăng nhập ngay?";
  return `Bạn cần đăng nhập để ${feature}. Đăng nhập ngay?`;
}

export function requireLogin(
  goLogin: () => void,
  feature = "sử dụng tính năng này",
): boolean {
  if (useSession.getState().signedIn) return true;
  useNotiDialog.getState().show({
    title: "Cần đăng nhập",
    body: benefitFor(feature),
    actions: [
      { label: "Để sau", style: "cancel" },
      { label: "Đăng nhập", onPress: goLogin },
    ],
  });
  return false;
}
