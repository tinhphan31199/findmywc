import { Animated, Modal, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import type { ReactNode } from "react";
import { colors, fonts, radius, scrim, spacing } from "../theme";

// Dialog trung tâm dùng chung cho cả app: 1 backdrop Pressable duy nhất,
// thẻ View tách biệt (không lồng TouchableOpacity), có role alert/dialog và
// accessibilityViewIsModal để trình đọc màn hình không đọc nền phía sau.
export function AppDialog({
  visible,
  onDismiss,
  dismissLabel,
  accessibilityRole = "alert",
  icon,
  title,
  body,
  children,
  actions,
  scale,
  cardStyle,
}: {
  visible: boolean;
  onDismiss: () => void;
  dismissLabel: string;
  accessibilityRole?: "alert" | "dialog";
  icon?: ReactNode;
  title: string;
  body?: string | null;
  children?: ReactNode;
  actions?: ReactNode;
  scale?: Animated.Value;
  cardStyle?: ViewStyle;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
        />
        <View style={styles.center} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.cardWrap,
              scale ? { transform: [{ scale }] } : null,
            ]}
          >
            <View
              style={[styles.card, cardStyle]}
              accessibilityViewIsModal
              role={accessibilityRole}
              onStartShouldSetResponder={() => true}
            >
              {icon ? <View style={styles.iconSlot}>{icon}</View> : null}
              <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>
                {title}
              </Text>
              {body ? <Text style={styles.body}>{body}</Text> : null}
              {children}
              {actions ? <View style={styles.actions}>{actions}</View> : null}
            </View>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: scrim.ink45,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  cardWrap: { width: "100%", maxWidth: 360 },
  card: {
    width: "100%",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sheet,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  iconSlot: { alignItems: "center", justifyContent: "center" },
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
  actions: {
    gap: spacing.sm,
    alignSelf: "stretch",
    marginTop: spacing.xs,
  },
});
