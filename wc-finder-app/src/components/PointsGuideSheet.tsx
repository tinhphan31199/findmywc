import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ArtIconName } from "../assets/iconArtSource";
import type { GamificationSummary, PointsRule } from "../services/user";
import { gamificationIcon } from "../utils/gamification";
import { colors, fonts, outline, scrim, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";
import { Chevron, XMark } from "./icons";

const DEFAULT_RULES: PointsRule[] = [
  { action: "TOILET_ADDED", label: "Thêm WC mới", points: 20 },
  { action: "TOILET_VERIFIED", label: "Xác minh địa điểm", points: 10 },
];

type Suggestion = PointsRule & {
  icon: ArtIconName;
  tileBg: string;
  desc: string;
  cta: string;
  hint: string;
  primary?: boolean;
  onPress: () => void;
};

export function PointsGuideSheet({
  visible,
  summary,
  loading,
  signedIn,
  onAddToilet,
  onVerify,
  onClose,
}: {
  visible: boolean;
  summary?: GamificationSummary | null;
  loading?: boolean;
  signedIn?: boolean;
  onAddToilet: () => void;
  onVerify: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  const known = summary?.points_rules?.filter(
    (r) => r.action === "TOILET_ADDED" || r.action === "TOILET_VERIFIED",
  );
  const rules = known?.length ? known : DEFAULT_RULES;
  const suggestions: Suggestion[] = rules.map((rule) => {
    if (rule.action === "TOILET_ADDED") {
      return {
        ...rule,
        icon: "plus",
        tileBg: colors.mintBg,
        desc: "Chụp ảnh, đặt tên và ghim vị trí một WC bạn biết. Điểm cộng ngay khi lưu thành công.",
        cta: "Thêm WC mới",
        hint: "Mở màn thêm WC mới để nhận điểm",
        primary: true,
        onPress: onAddToilet,
      };
    }
    return {
      ...rule,
      icon: "shield",
      tileBg: colors.skySoft,
      desc: "Mở một WC quanh bạn và xác nhận vẫn đang hoạt động để cộng đồng tin tưởng hơn.",
      cta: "Mở bản đồ để xác minh",
      hint: "Mở bản đồ để tìm WC cần xác minh",
      onPress: onVerify,
    };
  });

  const next = summary?.next_level ?? null;
  const progress = Math.min(1, Math.max(0, summary?.progress ?? 0));
  const pct = Math.round(progress * 100);
  const personal = !!summary && !!signedIn;
  let summaryTitle = "Đăng nhập để tích điểm";
  let summarySub = "Điểm, cấp độ và huy hiệu được lưu theo tài khoản của bạn.";
  let summaryIcon: ArtIconName = "trophy";
  if (signedIn) {
    if (summary) {
      summaryIcon = gamificationIcon(summary.level.icon, "trophy");
      summaryTitle = `${summary.points} điểm đóng góp`;
      summarySub = next
        ? `Còn ${summary.points_to_next} điểm để lên ${next.name}`
        : `Đã đạt cấp ${summary.level.name} · tiếp tục đóng góp nhé!`;
    } else if (loading) {
      summaryTitle = "Đang tải điểm của bạn...";
      summarySub = "Các gợi ý bên dưới vẫn dùng được ngay.";
    } else {
      summaryTitle = "Sẵn sàng nhận điểm";
      summarySub = "Thêm WC mới hoặc xác minh địa điểm để bắt đầu.";
    }
  }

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
          accessibilityLabel="Đóng gợi ý tăng điểm"
        />
        <View
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}
          accessibilityViewIsModal
        >
          <View style={styles.handle} />
          <View style={styles.headRow}>
            <View style={styles.headTexts}>
              <Text style={styles.title} accessibilityRole="header">
                Gợi ý tăng điểm
              </Text>
              <Text style={styles.subtitle}>
                Chọn một việc làm ngay để cộng điểm cho cộng đồng.
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={8}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Đóng gợi ý tăng điểm"
            >
              <XMark size={12} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={styles.list}
          >
            <View style={styles.summary}>
              <View style={styles.summaryTop}>
                <View style={styles.summaryIcon}>
                  <ArtIcon name={summaryIcon} size={22} />
                </View>
                <View style={styles.summaryTexts}>
                  <Text style={styles.summaryTitle}>{summaryTitle}</Text>
                  <Text style={styles.summarySub}>{summarySub}</Text>
                </View>
                {personal ? (
                  <View style={styles.pctPill}>
                    <Text style={styles.pctText}>{pct}%</Text>
                  </View>
                ) : null}
              </View>
              {personal ? (
                <View
                  style={styles.track}
                  accessibilityRole="progressbar"
                  accessibilityLabel="Tiến độ cấp độ"
                  accessibilityValue={{ min: 0, max: 100, now: pct }}
                >
                  <View
                    style={[
                      styles.fill,
                      { flex: Math.max(progress, 0.001) },
                    ]}
                  />
                  <View style={{ flex: Math.max(1 - progress, 0.001) }} />
                </View>
              ) : null}
            </View>

            {suggestions.map((item) => (
              <View
                key={item.action}
                style={[styles.card, item.primary && styles.cardPrimary]}
              >
                <View style={styles.cardTop}>
                  <View
                    style={[styles.cardIcon, { backgroundColor: item.tileBg }]}
                  >
                    <ArtIcon name={item.icon} size={28} />
                  </View>
                  <View style={styles.cardBody}>
                    <View style={styles.cardTitleRow}>
                      <Text style={styles.cardTitle}>{item.label}</Text>
                      <View style={styles.pointsPill}>
                        <Text style={styles.pointsPillText}>
                          +{item.points} điểm
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.cardDesc}>{item.desc}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={item.onPress}
                  activeOpacity={0.85}
                  style={[
                    styles.cardBtn,
                    item.primary && styles.cardBtnPrimary,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.cta}, nhận ${item.points} điểm`}
                  accessibilityHint={item.hint}
                >
                  <Text
                    style={[
                      styles.cardBtnText,
                      item.primary && styles.cardBtnTextPrimary,
                    ]}
                  >
                    {item.cta}
                  </Text>
                  <Chevron
                    direction="right"
                    size={11}
                    color={item.primary ? colors.surface : colors.primaryDeep}
                  />
                </TouchableOpacity>
              </View>
            ))}

            <View style={styles.tipBox}>
              <View style={styles.tipHead}>
                <ArtIcon name="sprout" size={18} />
                <Text style={styles.tipTitle}>Mẹo nhỏ</Text>
              </View>
              <Text style={styles.tipText}>
                Không tự xác minh WC do mình thêm; mỗi WC chỉ tính điểm xác
                minh một lần cho mỗi người.
              </Text>
            </View>
          </ScrollView>
        </View>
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
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    maxHeight: "88%",
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 99,
    backgroundColor: colors.aqua,
    alignSelf: "center",
    marginBottom: spacing.sm,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  headTexts: { flex: 1, minWidth: 0, gap: 2 },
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
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  list: { gap: spacing.md, paddingBottom: spacing.sm },
  summary: {
    backgroundColor: colors.surfaceTint,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: outline.aqua30,
    padding: spacing.md,
    gap: spacing.sm,
  },
  summaryTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  summaryIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.mintBg,
    borderWidth: 1,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  summaryTexts: { flex: 1, minWidth: 0, gap: 2 },
  summaryTitle: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  summarySub: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  pctPill: {
    minHeight: 26,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  pctText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
  track: {
    flexDirection: "row",
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accentSoft,
    overflow: "hidden",
  },
  fill: { backgroundColor: colors.primary, borderRadius: 4 },
  card: {
    backgroundColor: colors.surfaceTint,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    gap: 10,
  },
  cardPrimary: { borderColor: outline.aqua40 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  cardBody: { flex: 1, minWidth: 0, gap: 4 },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  cardTitle: {
    flex: 1,
    minWidth: 0,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  pointsPill: {
    minHeight: 24,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  pointsPillText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.extraBold,
    color: colors.amber,
  },
  cardDesc: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  cardBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
  },
  cardBtnPrimary: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  cardBtnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
  cardBtnTextPrimary: { color: colors.surface },
  tipBox: {
    backgroundColor: colors.amberBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.amberLine,
    padding: spacing.md,
    gap: 4,
  },
  tipHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  tipTitle: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.amber,
  },
  tipText: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
  },
});
