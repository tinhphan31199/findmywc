import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useToast } from "../stores/toast";
import { colors, fonts, spacing } from "../theme";

// Toast nổi ngay trên tab bar (không che map/nội dung giữa màn hình),
// có action phụ (vd. Hoàn tác) thì bubble bấm được.
export function Toast() {
  const message = useToast((s) => s.message);
  const action = useToast((s) => s.action);
  const hide = useToast((s) => s.hide);
  if (!message) return null;
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.bubble}>
        <Text style={styles.text} numberOfLines={2}>
          {message}
        </Text>
        {action && (
          <TouchableOpacity
            onPress={() => {
              action.onPress();
              hide();
            }}
            hitSlop={8}
            style={styles.action}
            accessibilityRole="button"
            accessibilityLabel={action.label}
          >
            <Text style={styles.actionText}>{action.label}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 110,
    paddingHorizontal: spacing.lg,
  },
  bubble: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "100%",
    backgroundColor: colors.primaryDeep,
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 8,
    minHeight: 48,
    gap: spacing.sm,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  text: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.surface,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    flexShrink: 1,
  },
  action: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
  },
  actionText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
});
