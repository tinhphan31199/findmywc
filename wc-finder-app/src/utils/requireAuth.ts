import { useNotiDialog, type DialogIcon } from "../stores/dialog";
import { useSession } from "../stores/session";
import {
  clearPendingAuthAction,
  setPendingAuthAction,
} from "./authFlow";

// Chặn các chức năng cần tài khoản (yêu thích / đánh giá / check-in...).
// - Đã login -> trả về true, caller cứ tiếp tục.
// - Khách -> hiện modal bắt đăng nhập, bấm "Đăng nhập" thì chạy goLogin
//   (caller truyền () => navigation.navigate("Login")), trả về false.
//
// Body nói lợi ích theo từng tính năng (không chung chung) để tăng convert;
// icon đổi theo tính năng (tim cho yêu thích, đồng hồ cho lịch sử...)
// thay vì luôn hiện chuông.
function featureMeta(feature: string): { body: string; icon: DialogIcon } {
  if (feature.includes("yêu thích"))
    return {
      icon: "heart",
      body: "Lưu WC yêu thích đồng bộ mọi thiết bị, đổi máy không mất. Đăng nhập ngay?",
    };
  if (feature.includes("thông báo"))
    return {
      icon: "bell",
      body: "Nhận tin WC mới, đánh giá và cập nhật quanh bạn. Đăng nhập ngay?",
    };
  if (feature.includes("lịch sử"))
    return {
      icon: "clock",
      body: "Xem lại mọi nơi đã tìm, đồng bộ mọi thiết bị. Đăng nhập ngay?",
    };
  if (
    feature.includes("check-in") ||
    feature.includes("đóng góp") ||
    feature.includes("đánh giá") ||
    feature.includes("ảnh")
  )
    return {
      icon: "plus",
      body: "Điểm của bạn lên bản đồ cho cả cộng đồng, có streak điểm. Đăng nhập ngay?",
    };
  if (feature.includes("xác minh"))
    return {
      icon: "shield",
      body: "Xác minh WC giúp cộng đồng tin tưởng hơn và nhận +10 điểm. Đăng nhập ngay?",
    };
  if (feature.includes("cài đặt"))
    return {
      icon: "gear",
      body: "Đồng bộ cài đặt, radius và tùy chọn mọi thiết bị. Đăng nhập ngay?",
    };
  return {
    icon: "bell",
    body: `Bạn cần đăng nhập để ${feature}. Đăng nhập ngay?`,
  };
}

export function requireLogin(
  goLogin: () => void,
  feature = "sử dụng tính năng này",
  onAuthorized?: () => void,
): boolean {
  if (useSession.getState().signedIn) return true;
  const meta = featureMeta(feature);
  useNotiDialog.getState().show({
    title: "Cần đăng nhập",
    body: meta.body,
    icon: meta.icon,
    actions: [
      { label: "Để sau", style: "cancel", onPress: clearPendingAuthAction },
      {
        label: "Đăng nhập",
        onPress: () => {
          if (onAuthorized) setPendingAuthAction(onAuthorized);
          else clearPendingAuthAction();
          goLogin();
        },
      },
    ],
  });
  return false;
}
