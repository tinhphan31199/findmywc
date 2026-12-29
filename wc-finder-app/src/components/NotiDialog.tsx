import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { ButtonArtName } from "../assets/buttonArtSource";
import { useNotiDialog, type DialogIcon } from "../stores/dialog";
import { colors, fonts, outline, radius, scrim, spacing } from "../theme";
import { ArtButton } from "./ArtButton";
import { ArtIcon } from "./ArtIcon";

// Nhãn nút dialog đã đúc sẵn trong ảnh nút 3D (khóa là nhãn viết thường); nhãn
// chưa có ảnh thì giữ nút chữ theo theme cũ để dialog không bao giờ mất nút.
const ACTION_ART: Record<string, ButtonArtName> = {
  "đăng nhập": "dlgLogin",
  "để sau": "permLater",
  "hủy": "dlgCancel",
  "xóa": "dlgDelete",
  "xóa tài khoản": "dlgDeleteAccount",
  "đăng xuất": "dlgLogout",
  "chụp ảnh": "dlgCamera",
  "chọn từ thư viện": "dlgLibrary",
};

// Icon đầu thẻ đổi theo ngữ cảnh dialog (chuông/tim/đồng hồ/điểm…)
// thay vì luôn là chuông như trước.
function DialogGlyph({ icon }: { icon: DialogIcon }) {
  switch (icon) {
    case "heart":
      return <ArtIcon name="heart" size={32} />;
    case "clock":
      return <ArtIcon name="clock" size={32} />;
    case "plus":
      return <ArtIcon name="plus" size={32} />;
    case "gear":
      return <ArtIcon name="gear" size={32} />;
    case "shield":
      return <ArtIcon name="shield" size={32} />;
    default:
      return <ArtIcon name="bell" size={34} />;
  }
}

// Popup xác nhận dùng chung (thay Alert.alert nhiều nút):
// thẻ trắng bo tròn + tile icon + tiêu đề + nội dung, cùng họ Noti.
// Render 1 lần ở root (cạnh Toast), mở bằng useNotiDialog.show().
export function NotiDialog() {
  const visible = useNotiDialog((s) => s.visible);
  const title = useNotiDialog((s) => s.title);
  const body = useNotiDialog((s) => s.body);
  const icon = useNotiDialog((s) => s.icon);
  const actions = useNotiDialog((s) => s.actions);
  const press = useNotiDialog((s) => s.press);
  const hide = useNotiDialog((s) => s.hide);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={hide}
    >
      <TouchableOpacity
        style={styles.backdrop}
        activeOpacity={1}
        onPress={hide}
        accessibilityLabel="Đóng thông báo"
      >
        <TouchableOpacity
          activeOpacity={1}
          style={styles.card}
          accessibilityViewIsModal
        >
          <View style={styles.icon}>
            <DialogGlyph icon={icon} />
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          {body ? <Text style={styles.body}>{body}</Text> : null}
          <View style={styles.actions}>
            {actions.map((a, i) => {
              const art = ACTION_ART[a.label.trim().toLowerCase()];
              if (art) {
                return (
                  <ArtButton
                    key={`${a.label}-${i}`}
                    art={art}
                    onPress={() => press(i)}
                    accessibilityLabel={a.label}
                    fluid
                  />
                );
              }
              return (
                <TouchableOpacity
                  key={`${a.label}-${i}`}
                  onPress={() => press(i)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={a.label}
                  style={[
                    styles.btn,
                    a.style === "cancel" && styles.btnCancel,
                    a.style === "danger" && styles.btnDanger,
                  ]}
                >
                  <Text
                    style={[
                      styles.btnText,
                      a.style === "cancel" && styles.btnCancelText,
                    ]}
                  >
                    {a.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: scrim.ink45,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  // Thẻ trắng bo góc card, cùng họ thẻ Noti (viền aqua + bóng teal).
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  icon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.body,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
  actions: { gap: spacing.sm, alignSelf: "stretch", marginTop: spacing.xs },
  // Nút pill full-width: primary teal đậm, cancel nền nhạt, danger đỏ.
  btn: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.pill,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderWidth: 2,
    borderColor: outline.white65,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  btnText: {
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  btnCancel: {
    backgroundColor: colors.accentSoft,
    borderColor: outline.aqua25,
    shadowOpacity: 0.05,
    elevation: 1,
  },
  btnCancelText: { color: colors.primaryDeep },
  btnDanger: {
    backgroundColor: colors.errorText,
    borderColor: outline.white65,
  },
});
