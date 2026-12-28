import { useEffect, useRef, type ReactNode } from "react";
import {
  Animated,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { useAvatar } from "../stores/avatar";
import {
  AVATARS,
  FRAMES,
  avatarById,
  frameById,
  isFrameUnlocked,
  nextFrameForPoints,
  normalizePoints,
  unlockedFrameIds,
} from "../utils/avatar";
import { colors, fonts, outline, radius, scrim, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";
import { FlushyAvatar } from "./FlushyAvatar";

export function AvatarPickerModal({
  visible,
  points,
  onClose,
}: {
  visible: boolean;
  points: number;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const pop = useRef(new Animated.Value(1)).current;

  const avatarId = useAvatar((s) => s.avatarId);
  const frameId = useAvatar((s) => s.frameId);
  const bestPoints = useAvatar((s) => s.bestPoints);
  const setAvatar = useAvatar((s) => s.setAvatar);
  const setFrame = useAvatar((s) => s.setFrame);

  useEffect(() => {
    if (!visible || reducedMotion) {
      pop.setValue(1);
      return;
    }
    pop.setValue(0.94);
    const anim = Animated.spring(pop, {
      toValue: 1,
      speed: 20,
      bounciness: 7,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [visible, reducedMotion, pop]);

  if (!visible) return null;

  const score = Math.max(normalizePoints(points), bestPoints);
  const avatar = avatarById(avatarId);
  const frame = frameById(frameId);
  const nextFrame = nextFrameForPoints(score);
  const unlockedCount = unlockedFrameIds(score).length;
  const maxCardHeight = Math.max(
    160,
    height - insets.top - insets.bottom - spacing.xl,
  );

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: insets.top + spacing.md,
            paddingBottom: insets.bottom + spacing.md,
          },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Đóng bảng chọn avatar"
        />
        <Animated.View
          style={[
            styles.cardWrap,
            { maxHeight: maxCardHeight, transform: [{ scale: pop }] },
          ]}
        >
          <View style={styles.card} accessibilityViewIsModal>
            <View style={styles.header}>
              <View style={styles.headerCopy}>
                <Text style={styles.kicker}>BỘ SƯU TẬP FLUSHY</Text>
                <Text style={styles.title}>Đổi avatar</Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                hitSlop={10}
                activeOpacity={0.8}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Đóng bảng chọn avatar"
              >
                <ArtIcon name="close" size={18} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <View style={styles.previewCard}>
                <FlushyAvatar
                  avatarId={avatarId}
                  frameId={frameId}
                  size={88}
                />
                <View style={styles.previewCopy}>
                  <Text style={styles.previewName} numberOfLines={2}>
                    {avatar.name}
                  </Text>
                  <Text style={styles.previewPersona} numberOfLines={3}>
                    {avatar.personality}
                  </Text>
                  <View style={styles.previewFramePill}>
                    <ArtIcon name="star" size={13} />
                    <Text
                      style={styles.previewFrameText}
                      numberOfLines={1}
                    >
                      {frame.name}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.section}>
                <SectionHead
                  title="Ảnh có sẵn"
                  meta={`${AVATARS.length} avatar`}
                />
                <View style={styles.avatarGrid}>
                  {AVATARS.map((item) => {
                    const selected = item.id === avatarId;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        activeOpacity={0.8}
                        onPress={() => setAvatar(item.id)}
                        style={styles.avatarCell}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Avatar ${item.name}: ${item.personality}`}
                      >
                        <View
                          style={[
                            styles.avatarThumbRing,
                            selected && styles.avatarThumbRingSelected,
                          ]}
                        >
                          <View
                            style={[
                              styles.avatarThumb,
                              { backgroundColor: item.tint },
                            ]}
                          >
                            <Image
                              source={item.art.source}
                              style={styles.avatarThumbImage}
                              resizeMode="contain"
                              accessible={false}
                            />
                          </View>
                          {selected ? (
                            <View style={styles.checkBubble}>
                              <ArtIcon name="check" size={12} />
                            </View>
                          ) : null}
                        </View>
                        <Text
                          style={[
                            styles.avatarCellName,
                            selected && styles.avatarCellNameSelected,
                          ]}
                          numberOfLines={2}
                        >
                          {item.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.section}>
                <SectionHead
                  title="Khung avatar"
                  meta={`${unlockedCount}/${FRAMES.length} đã mở`}
                  right={
                    <View style={styles.pointsPill}>
                      <ArtIcon name="star" size={14} />
                      <Text style={styles.pointsText}>{score} điểm</Text>
                    </View>
                  }
                />
                <Text style={styles.frameHint}>
                  {nextFrame
                    ? `Còn ${nextFrame.minPoints - score} điểm để mở khóa khung ${nextFrame.name} (${nextFrame.minPoints} điểm).`
                    : "Bạn đã mở khóa toàn bộ khung avatar. Tuyệt vời!"}
                </Text>
                <View style={styles.frameList}>
                  {FRAMES.map((item) => {
                    const unlocked = isFrameUnlocked(item.id, score);
                    const selected = frameId === item.id;
                    const missing = Math.max(0, item.minPoints - score);
                    const statusText = selected
                      ? item.minPoints === 0
                        ? "Đang dùng • Mặc định"
                        : `Đang dùng • Mở khóa ở ${item.minPoints} điểm`
                      : unlocked
                        ? item.minPoints === 0
                          ? "Mặc định • 0 điểm"
                          : `Mở khóa ở ${item.minPoints} điểm • ${item.levelLabel}`
                        : `Cần ${item.minPoints} điểm • còn thiếu ${missing} điểm`;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        activeOpacity={unlocked ? 0.8 : 1}
                        onPress={() => setFrame(item.id, score)}
                        disabled={!unlocked}
                        style={[
                          styles.frameCard,
                          selected && styles.frameCardSelected,
                          !unlocked && styles.frameCardLocked,
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{
                          selected,
                          disabled: !unlocked,
                        }}
                        accessibilityLabel={
                          unlocked
                            ? `Khung ${item.name}: ${item.description}${selected ? ". Đang dùng" : ""}`
                            : `Khung ${item.name} chưa mở khóa: cần ${item.minPoints} điểm, còn thiếu ${missing} điểm`
                        }
                      >
                        <View
                          style={
                            !unlocked ? styles.lockedPreview : undefined
                          }
                        >
                          <FlushyAvatar
                            avatarId={avatarId}
                            frameId={item.id}
                            size={48}
                          />
                        </View>
                        <View style={styles.frameBody}>
                          <Text
                            style={[
                              styles.frameName,
                              !unlocked && styles.frameNameLocked,
                            ]}
                            numberOfLines={1}
                          >
                            {item.name}
                          </Text>
                          <Text
                            style={[
                              styles.frameDesc,
                              !unlocked && styles.frameDescLocked,
                            ]}
                            numberOfLines={2}
                          >
                            {item.description}
                          </Text>
                          <Text
                            style={[
                              styles.frameMeta,
                              !unlocked && styles.frameMetaLocked,
                            ]}
                            numberOfLines={2}
                          >
                            {statusText}
                          </Text>
                        </View>
                        <View
                          style={styles.frameIndicator}
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                        >
                          {selected ? (
                            <View style={styles.selectedIndicator}>
                              <ArtIcon name="check" size={13} />
                            </View>
                          ) : unlocked ? (
                            <View style={styles.emptyIndicator} />
                          ) : (
                            <ArtIcon name="lock" size={17} />
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.85}
              style={styles.doneBtn}
              accessibilityRole="button"
              accessibilityLabel="Xong, đóng bảng chọn avatar"
            >
              <Text style={styles.doneText}>Xong</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function SectionHead({
  title,
  meta,
  right,
}: {
  title: string;
  meta: string;
  right?: ReactNode;
}) {
  return (
    <View style={styles.sectionHead}>
      <View style={styles.sectionHeadCopy}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionMeta}>{meta}</Text>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: scrim.ink45,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  // Card vừa khung màn hình, phần danh sách cuộn bên trong để nút Xong
  // luôn nằm trong tầm tay.
  cardWrap: { width: "100%", maxWidth: 400, flexShrink: 1 },
  card: {
    width: "100%",
    flexShrink: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sheet,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  kicker: {
    includeFontPadding: false,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  scroll: { flexShrink: 1 },
  scrollContent: { gap: spacing.lg, paddingBottom: spacing.xs },
  previewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    padding: spacing.md,
  },
  previewCopy: { flex: 1, minWidth: 0, gap: 4 },
  previewName: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  previewPersona: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  previewFramePill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    maxWidth: "100%",
  },
  previewFrameText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.amber,
  },
  section: { gap: spacing.sm },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  sectionHeadCopy: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: 6,
    rowGap: 2,
  },
  sectionTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  sectionMeta: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.muted,
  },
  pointsPill: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  pointsText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.amber,
  },
  avatarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: spacing.md,
  },
  avatarCell: {
    width: "23%",
    alignItems: "center",
    gap: 6,
  },
  avatarThumbRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarThumbRingSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.accentSoft,
  },
  avatarThumb: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarThumbImage: { width: 50, height: 50 },
  checkBubble: {
    position: "absolute",
    top: -5,
    right: -5,
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.surfaceTint,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarCellName: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
    textAlign: "center",
  },
  avatarCellNameSelected: {
    color: colors.primaryDeep,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
  },
  frameHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  frameList: { gap: spacing.sm },
  frameCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
  },
  frameCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.accentSoft,
  },
  frameCardLocked: {
    backgroundColor: colors.canvas,
    borderColor: colors.line,
  },
  lockedPreview: { opacity: 0.5 },
  frameBody: { flex: 1, minWidth: 0, gap: 3 },
  frameName: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  frameNameLocked: { color: colors.body },
  frameDesc: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  frameDescLocked: { color: colors.muted },
  frameMeta: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.primaryDeep,
  },
  frameMetaLocked: { color: colors.amber },
  frameIndicator: {
    width: 24,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  selectedIndicator: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: outline.aqua35,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: outline.aqua30,
    backgroundColor: colors.surface,
  },
  doneBtn: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryDark,
    borderWidth: 2,
    borderColor: outline.white65,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  doneText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.surface,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
});
