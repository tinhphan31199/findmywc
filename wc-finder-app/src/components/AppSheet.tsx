import { useEffect, useRef, type ReactNode } from "react";
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { colors, fonts, outline, radius, scrim, spacing } from "../theme";
import { CloseGlyph } from "./icons";

// Bottom sheet dạng modal dùng chung: cùng format với FilterSheet (viền
// aqua 3px trên đỉnh, handle aqua, badge 44px, nút đóng 44px) + kéo handle
// xuống để đóng. 1 backdrop Pressable duy nhất, thân sheet là View có role
// dialog + accessibilityViewIsModal.
export function AppSheet({
  visible,
  onClose,
  accessibilityLabel,
  title,
  subtitle,
  badge,
  maxHeight = "88%",
  children,
  contentContainerStyle,
  scrollBounces = true,
  contentRole,
  keyboardShouldPersistTaps,
}: {
  visible: boolean;
  onClose: () => void;
  accessibilityLabel: string;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  maxHeight?: `${number}%` | number;
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  scrollBounces?: boolean;
  contentRole?: "radiogroup";
  keyboardShouldPersistTaps?: "always" | "never" | "handled";
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const translateY = useRef(new Animated.Value(0)).current;
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      closingRef.current = false;
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dy) > 4 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) translateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 80 || gs.vy > 0.8) {
          if (closingRef.current) return;
          closingRef.current = true;
          if (reducedMotion) {
            translateY.setValue(0);
            onCloseRef.current();
            return;
          }
          Animated.timing(translateY, {
            toValue: 360,
            duration: 160,
            useNativeDriver: true,
          }).start(() => {
            translateY.setValue(0);
            onCloseRef.current();
          });
          return;
        }
        Animated.spring(translateY, {
          toValue: 0,
          speed: 20,
          bounciness: 6,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateY, {
          toValue: 0,
          speed: 20,
          bounciness: 6,
          useNativeDriver: true,
        }).start();
      },
    }),
  ).current;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.bg}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
        />
        <Animated.View
          style={[
            styles.sheet,
            {
              maxHeight,
              paddingBottom: insets.bottom + spacing.lg,
              transform: [{ translateY }],
            },
          ]}
          accessibilityViewIsModal
          role="dialog"
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.handleZone} {...responder.panHandlers}>
            <View style={styles.handle} />
          </View>
          <View style={styles.header}>
            {badge ? <View style={styles.headBadge}>{badge}</View> : null}
            <View style={styles.headCopy}>
              <Text
                style={styles.title}
                accessibilityRole="header"
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.subtitle} numberOfLines={2}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={8}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={accessibilityLabel}
            >
              <CloseGlyph size={20} color={colors.body} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={scrollBounces}
            contentContainerStyle={[styles.content, contentContainerStyle]}
            accessibilityRole={contentRole}
            keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: {
    flex: 1,
    backgroundColor: scrim.ink45,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopWidth: 3,
    borderTopColor: colors.aqua,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  handleZone: {
    alignSelf: "stretch",
    alignItems: "center",
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  handle: {
    width: 48,
    height: 5,
    borderRadius: 99,
    backgroundColor: colors.aqua,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  headBadge: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  headCopy: { flex: 1, minWidth: 0, gap: 2 },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  subtitle: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  content: { paddingBottom: spacing.sm },
});
