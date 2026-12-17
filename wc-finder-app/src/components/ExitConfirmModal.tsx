import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { BUBBLE_MASCOT_ANIM } from "../assets/bubbleMascotSource";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { colors, fonts, outline, radius, scrim, spacing } from "../theme";

// Dialog xác nhận thoát app (thay vì đóng ngay khi bấm back ở màn chính):
// card trắng cùng họ NotiDialog, logo là nhân vật động WebP (boomerang loop)
// render bằng expo-image — RN Image không animate WebP trên release.
export function ExitConfirmModal({
  visible,
  onStay,
  onExit,
}: {
  visible: boolean;
  onStay: () => void;
  onExit: () => void;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onStay}
    >
      <TouchableOpacity
        style={styles.backdrop}
        activeOpacity={1}
        onPress={onStay}
        accessibilityLabel="Ở lại ứng dụng"
      >
        <TouchableOpacity
          activeOpacity={1}
          style={styles.card}
          onPress={() => {}}
        >
          <Image
            source={BUBBLE_MASCOT_ANIM}
            style={styles.mascot}
            contentFit="contain"
            autoplay={!reducedMotion}
            transition={0}
            accessibilityIgnoresInvertColors
          />
          <Text style={styles.title}>Thoát khỏi Flushy?</Text>
          <Text style={styles.body}>
            Bạn muốn đóng ứng dụng? WC sạch gần bạn sẽ chờ bạn quay lại nha.
          </Text>
          <View style={styles.actions}>
            <TouchableOpacity
              onPress={onStay}
              activeOpacity={0.85}
              style={[styles.btn, styles.btnStay]}
              accessibilityRole="button"
            >
              <Text style={styles.btnStayText}>Ở lại</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onExit}
              activeOpacity={0.85}
              style={[styles.btn, styles.btnExit]}
              accessibilityRole="button"
            >
              <Text style={styles.btnExitText}>Thoát ứng dụng</Text>
            </TouchableOpacity>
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
  // Tile "đồ chơi" như mascot Splash: bo góc mềm, viền trắng, bóng teal.
  mascot: {
    width: 132,
    height: 132,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: colors.surface,
    backgroundColor: colors.accentSoft,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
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
  actions: { gap: spacing.sm, alignSelf: "stretch", marginTop: spacing.xs },
  btn: {
    borderRadius: radius.pill,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderWidth: 2,
    borderColor: outline.white65,
  },
  // "Ở lại" là lựa chọn an toàn nên mang style primary; "Thoát" đỏ để rõ
  // hệ quả, xếp dưới cùng tránh chạm nhầm.
  btnStay: {
    backgroundColor: colors.primaryDark,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  btnStayText: {
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
  },
  btnExit: { backgroundColor: colors.danger, borderColor: outline.white65 },
  btnExitText: {
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
  },
});
