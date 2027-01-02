import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import { BUBBLE_MASCOT_ANIM } from "../assets/bubbleMascotSource";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { colors, spacing } from "../theme";
import { AppDialog } from "./AppDialog";
import { ArtButton } from "./ArtButton";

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
    <AppDialog
      visible={visible}
      onDismiss={onStay}
      dismissLabel="Ở lại ứng dụng"
      accessibilityRole="alert"
      icon={
        <Image
          source={BUBBLE_MASCOT_ANIM.source}
          style={styles.mascot}
          contentFit="contain"
          autoplay={!reducedMotion}
          transition={0}
          accessibilityIgnoresInvertColors
        />
      }
      title="Thoát khỏi Flushy?"
      body="Bạn muốn đóng ứng dụng? WC sạch gần bạn sẽ chờ bạn quay lại nha."
      actions={
        <>
          <ArtButton
            art="exitStay"
            onPress={onStay}
            accessibilityLabel="Ở lại"
            fluid
          />
          <ArtButton
            art="exitLeave"
            onPress={onExit}
            accessibilityLabel="Thoát ứng dụng"
            fluid
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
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
    marginBottom: spacing.xs,
  },
});
