import { useEffect, useState } from "react";
import { Keyboard, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useToast } from "../stores/toast";
import { colors, fonts, outline, spacing } from "../theme";
import { BOTTOM_NAV_HEIGHT } from "./BottomNav";

// Toast nổi theo đúng chrome hiện tại: trên tab bar khi đang ở Main,
// sát đáy ở màn stack và né bàn phím khi đang nhập liệu.
export function Toast({ routeName }: { routeName?: string }) {
  const insets = useSafeAreaInsets();
  const message = useToast((s) => s.message);
  const action = useToast((s) => s.action);
  const hide = useToast((s) => s.hide);
  const [keyboard, setKeyboard] = useState({ up: false, height: 0 });
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      setKeyboard({ up: true, height: e.endCoordinates.height });
    });
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboard({ up: false, height: 0 });
    });
    return () => {
      show.remove();
      hideSub.remove();
    };
  }, []);
  if (!message) return null;
  const hasBottomNav = routeName === "Main" && !keyboard.up;
  const keyboardSpace = Platform.OS === "ios" ? keyboard.height : 0;
  return (
    <View
      style={[
        styles.overlay,
        {
          paddingBottom:
            Math.max(insets.bottom, 8) +
            spacing.sm +
            (hasBottomNav ? BOTTOM_NAV_HEIGHT : 0) +
            keyboardSpace,
        },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.bubble}>
        <Text
          style={styles.text}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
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
    paddingHorizontal: spacing.lg,
  },
  bubble: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "100%",
    backgroundColor: colors.primaryDeep,
    borderRadius: 24,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 48,
    gap: spacing.sm,
    borderWidth: 2,
    borderColor: outline.white65,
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
    paddingHorizontal: spacing.lg,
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
