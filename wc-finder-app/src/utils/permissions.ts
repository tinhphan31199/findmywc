import { Linking, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { askPermission } from "../stores/permissionDialog";
import { noti } from "./noti";

// Mở thẳng trang bật định vị của hệ thống (openSettings chỉ mở App Info).
export function openLocationSettings() {
  if (Platform.OS === "android") {
    Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS").catch(() =>
      Linking.openSettings(),
    );
  } else {
    Linking.openSettings();
  }
}

const CAMERA_PRIMER = {
  kind: "camera" as const,
  kicker: "QUYỀN CAMERA",
  title: "Cho phép Flushy dùng camera?",
  body: "Flushy mở camera để bạn chụp ảnh nhà vệ sinh, giúp mọi người dễ nhận biết hơn.",
  reasons: [
    "Chụp ảnh WC ngay trong ứng dụng",
    "Ảnh chỉ được gửi khi bạn đồng ý lưu",
  ],
  confirmLabel: "Cho phép camera",
  cancelLabel: "Để sau",
};

const CAMERA_DENIED = {
  kind: "camera" as const,
  kicker: "QUYỀN CAMERA",
  title: "Chưa có quyền camera",
  body: "Camera đang bị tắt với Flushy. Mở Cài đặt và bật Camera để chụp ảnh nhà vệ sinh nhé.",
  confirmLabel: "Mở Cài đặt",
  cancelLabel: "Để sau",
};

async function askOpenCameraSettings() {
  const go = await askPermission(CAMERA_DENIED);
  if (go) await Linking.openSettings().catch(() => {});
}

// Xin quyền camera: hỏi bằng popup của app trước, user đồng ý mới gọi hộp
// thoại hệ thống. Quyền đã tắt hẳn (không hỏi lại được) thì hướng dẫn mở
// Cài đặt bằng popup của app.
export async function ensureCameraPermission(): Promise<boolean> {
  let perm = await ImagePicker.getCameraPermissionsAsync();
  if (perm.granted) return true;
  if (!perm.canAskAgain) {
    await askOpenCameraSettings();
    return false;
  }
  const agreed = await askPermission(CAMERA_PRIMER);
  if (!agreed) return false;
  perm = await ImagePicker.requestCameraPermissionsAsync();
  if (perm.granted) return true;
  if (!perm.canAskAgain) {
    await askOpenCameraSettings();
    return false;
  }
  noti("Chưa cấp quyền camera", "Bấm lại khi bạn muốn chụp ảnh nhé.");
  return false;
}
