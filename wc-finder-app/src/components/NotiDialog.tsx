import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNotiDialog } from "../stores/dialog";
import { colors, fonts } from "../theme";
import { BellGlyph } from "./icons";

// Popup xác nhận dùng chung (thay Alert.alert nhiều nút):
// thẻ trắng bo tròn + tile icon + tiêu đề + nội dung, cùng họ Noti.
// Render 1 lần ở root (cạnh Toast), mở bằng useNotiDialog.show().
export function NotiDialog() {
  const visible = useNotiDialog((s) => s.visible);
  const title = useNotiDialog((s) => s.title);
  const body = useNotiDialog((s) => s.body);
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
        <TouchableOpacity activeOpacity={1} style={styles.card}>
          <View style={styles.icon}>
            <BellGlyph size={28} />
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          {body ? <Text style={styles.body}>{body}</Text> : null}
          <View style={styles.actions}>
            {actions.map((a, i) => (
              <TouchableOpacity
                key={`${a.label}-${i}`}
                onPress={() => press(i)}
                activeOpacity={0.85}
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
            ))}
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(9,60,62,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  // Thẻ trắng bo 24, cùng họ thẻ Noti (viền aqua + bóng teal).
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 24,
    padding: 20,
    gap: 12,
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
    fontSize: 17,
    lineHeight: 23,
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
  actions: { gap: 8, alignSelf: "stretch", marginTop: 4 },
  // Nút pill full-width: primary teal đậm, cancel nền nhạt, danger đỏ.
  btn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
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
    fontSize: 15,
    lineHeight: 20,
  },
  btnCancel: {
    backgroundColor: colors.accentSoft,
    borderColor: "rgba(25,184,176,0.25)",
    shadowOpacity: 0.05,
    elevation: 1,
  },
  btnCancelText: { color: colors.primaryDark },
  btnDanger: {
    backgroundColor: colors.danger,
    borderColor: "rgba(255,255,255,0.65)",
  },
});
