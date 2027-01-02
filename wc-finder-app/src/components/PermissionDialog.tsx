import { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import {
  usePermissionDialog,
  type PermissionDialogKind,
} from "../stores/permissionDialog";
import type { ButtonArtName } from "../assets/buttonArtSource";
import { colors, fonts, outline, radius, spacing } from "../theme";
import { AppDialog } from "./AppDialog";
import { ArtButton } from "./ArtButton";
import { ArtIcon } from "./ArtIcon";
import { MicGlyph } from "./icons";

// Nền tile pastel theo từng loại quyền (chỉ nhấn nhá màu, diện tích nhỏ).
const TILE_BG: Record<PermissionDialogKind, string> = {
  location: colors.aqua,
  gps: colors.sky,
  camera: colors.peach,
  library: colors.lilac,
  microphone: colors.sunny,
};

// Nhãn nút đã đúc sẵn trong ảnh nút 3D (khóa là nhãn viết thường); nhãn chưa
// có ảnh thì giữ nút chữ theo theme cũ để dialog không bao giờ mất nút.
const CONFIRM_ART: Record<string, ButtonArtName> = {
  "cho phép vị trí": "permAllowLoc",
  "cho phép camera": "permAllowCam",
  "mở cài đặt": "permOpenSettings",
};
const CANCEL_ART: Record<string, ButtonArtName> = {
  "để sau": "permLater",
};

function KindGlyph({ kind }: { kind: PermissionDialogKind }) {
  switch (kind) {
    case "camera":
      return <ArtIcon name="camera" size={40} />;
    case "library":
      return <ArtIcon name="gallery" size={38} />;
    case "microphone":
      return (
        <MicGlyph size={38} color={colors.primaryDark} fill={colors.surface} />
      );
    case "gps":
    case "location":
    default:
      return <ArtIcon name="pin" size={38} />;
  }
}

// Popup xác nhận quyền hệ thống theo UI app (vị trí / GPS / camera / thư
// viện ảnh). Hộp thoại cấp quyền thật của Android/iOS vẫn do hệ thống vẽ
// (không thể thay thế), nên popup này là bước hỏi trước theo giọng app —
// user đồng ý mới gọi hộp thoại hệ thống — và là nơi giải thích khi quyền
// đã bị tắt (kèm nút Mở Cài đặt).
export function PermissionDialog() {
  const visible = usePermissionDialog((s) => s.visible);
  const options = usePermissionDialog((s) => s.options);
  const answer = usePermissionDialog((s) => s.answer);
  const reducedMotion = useReducedMotion();
  const pop = useRef(new Animated.Value(1)).current;

  // Card "nảy" nhẹ khi mở (toy-like) — tắt khi hệ thống giảm chuyển động.
  useEffect(() => {
    if (!visible || reducedMotion) {
      pop.setValue(1);
      return;
    }
    pop.setValue(0.92);
    Animated.spring(pop, {
      toValue: 1,
      speed: 20,
      bounciness: 8,
      useNativeDriver: true,
    }).start();
  }, [visible, reducedMotion, pop]);

  if (!visible || !options) return null;

  const cancelLabel = options.cancelLabel ?? "Để sau";
  const confirmArt = CONFIRM_ART[options.confirmLabel.trim().toLowerCase()];
  const cancelArt = CANCEL_ART[cancelLabel.trim().toLowerCase()];

  return (
    <AppDialog
      visible
      onDismiss={() => answer(false)}
      dismissLabel={cancelLabel}
      accessibilityRole="alert"
      scale={pop}
      icon={
        <View style={styles.headerStack}>
          <View
            style={[styles.iconTile, { backgroundColor: TILE_BG[options.kind] }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <KindGlyph kind={options.kind} />
          </View>
          {options.kicker ? (
            <View style={styles.kickerPill}>
              <Text style={styles.kickerText}>{options.kicker}</Text>
            </View>
          ) : null}
        </View>
      }
      title={options.title}
      body={options.body}
      actions={
        <>
          {confirmArt ? (
            <ArtButton
              art={confirmArt}
              onPress={() => answer(true)}
              accessibilityLabel={options.confirmLabel}
              fluid
            />
          ) : (
            <TouchableOpacity
              onPress={() => answer(true)}
              activeOpacity={0.85}
              style={[styles.btn, styles.btnPrimary]}
              accessibilityRole="button"
              accessibilityLabel={options.confirmLabel}
            >
              <Text style={styles.btnPrimaryText}>{options.confirmLabel}</Text>
            </TouchableOpacity>
          )}
          {cancelArt ? (
            <ArtButton
              art={cancelArt}
              onPress={() => answer(false)}
              accessibilityLabel={cancelLabel}
              fluid
            />
          ) : (
            <TouchableOpacity
              onPress={() => answer(false)}
              activeOpacity={0.85}
              style={[styles.btn, styles.btnCancel]}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
            >
              <Text style={styles.btnCancelText}>{cancelLabel}</Text>
            </TouchableOpacity>
          )}
        </>
      }
    >
      {options.reasons?.length ? (
        <View style={styles.reasons}>
          {options.reasons.map((reason) => (
            <View key={reason} style={styles.reasonRow}>
              <View style={styles.reasonDot} />
              <Text style={styles.reasonText}>{reason}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </AppDialog>
  );
}

const styles = StyleSheet.create({
  headerStack: { alignItems: "center", gap: spacing.md },
  // Tile "đồ chơi": bo mềm, viền trắng, bóng teal như mascot Splash.
  iconTile: {
    width: 76,
    height: 76,
    borderRadius: 26,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  kickerPill: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  kickerText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDeep,
    letterSpacing: 0.7,
  },
  // Khối lý do ngắn gọn: nền tint nhạt + chấm teal, dễ quét mắt.
  reasons: {
    alignSelf: "stretch",
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.input,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  reasonRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  reasonDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    flexShrink: 0,
  },
  reasonText: {
    flex: 1,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
    fontFamily: fonts.medium,
  },
  btn: {
    borderRadius: radius.pill,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderWidth: 2,
  },
  btnPrimary: {
    backgroundColor: colors.primaryDark,
    borderColor: outline.white65,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  btnPrimaryText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.surface,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  btnCancel: {
    backgroundColor: colors.accentSoft,
    borderColor: outline.aqua25,
  },
  btnCancelText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.primaryDeep,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
});
