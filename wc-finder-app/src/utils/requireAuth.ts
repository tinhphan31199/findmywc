import { useNotiDialog } from "../stores/dialog";
import { useSession } from "../stores/session";

// Chặn các chức năng cần tài khoản (yêu thích / đánh giá / check-in...).
// - Đã login -> trả về true, caller cứ tiếp tục.
// - Khách -> hiện modal bắt đăng nhập, bấm "Đăng nhập" thì chạy goLogin
//   (caller truyền () => navigation.navigate("Login")), trả về false.
export function requireLogin(
  goLogin: () => void,
  feature = "sử dụng tính năng này",
): boolean {
  if (useSession.getState().signedIn) return true;
  useNotiDialog.getState().show({
    title: "Cần đăng nhập",
    body: `Bạn cần đăng nhập để ${feature}. Đăng nhập ngay?`,
    actions: [
      { label: "Để sau", style: "cancel" },
      { label: "Đăng nhập", onPress: goLogin },
    ],
  });
  return false;
}
