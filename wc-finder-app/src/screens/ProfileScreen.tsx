import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import type { RootStackParamList } from "../navigation/types";
import { userApi } from "../services/user";
import { useFavorites } from "../stores/favorites";
import { useHistory, type HistoryEntry } from "../stores/history";
import { useSession } from "../stores/session";
import { useAvatar } from "../stores/avatar";
import { useNotiDialog } from "../stores/dialog";
import { requireLogin } from "../utils/requireAuth";
import {
  clearPendingAuthAction,
  setPendingAuthAction,
} from "../utils/authFlow";
import { avatarById, frameById } from "../utils/avatar";
import { Chevron } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { AvatarPickerModal } from "../components/AvatarPickerModal";
import { PointsGuideSheet } from "../components/PointsGuideSheet";
import { FlushyAvatar } from "../components/FlushyAvatar";
import { HeroBanner } from "../components/HeroBanner";
import { BOTTOM_NAV_HEIGHT } from "../components/BottomNav";
import type { ArtIconName } from "../assets/iconArtSource";
import { PROFILE_COVER } from "../assets/heroArtSource";
import { colors, fonts, outline, spacing } from "../theme";
import { gamificationIcon } from "../utils/gamification";

type Nav = NativeStackNavigationProp<RootStackParamList>;

const FALLBACK_LEVEL = {
  code: "EXPLORER",
  name: "Explorer",
  min_points: 0,
  icon: "sprout",
  description: "Khám phá và thêm những WC đầu tiên cho bản đồ.",
};

// Chuỗi ngày liên tiếp có review/check-in (tính từ hôm nay, cho phép
// hôm nay chưa có thì tính từ hôm qua).
function dayStreak(items: HistoryEntry[]): number {
  const days = new Set<string>();
  for (const it of items) {
    if (it.type !== "review" && it.type !== "checkin") continue;
    const d = new Date(it.createdAt);
    days.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
  }
  if (days.size === 0) return 0;
  const at = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };
  let streak = 0;
  let off = days.has(at(0)) ? 0 : 1;
  while (days.has(at(off))) {
    streak += 1;
    off += 1;
  }
  return streak;
}

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const navClear = BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8);
  const navigation = useNavigation<Nav>();
  const name = useSession((s) => s.name);
  const email = useSession((s) => s.email);
  const signedIn = useSession((s) => s.signedIn);
  const signOut = useSession((s) => s.signOut);
  const favCount = useFavorites((s) => s.items.length);
  const userId = useSession((s) => s.userId);
  const avatarId = useAvatar((s) => s.avatarId);
  const frameId = useAvatar((s) => s.frameId);
  const avatarBestPoints = useAvatar((s) => s.bestPoints);
  const avatarLoaded = useAvatar((s) => s.loaded);
  const avatarAccountId = useAvatar((s) => s.accountId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pointsGuideOpen, setPointsGuideOpen] = useState(false);
  // Số liệu thật từ API theo đúng tài khoản đang login.
  const stats = useQuery({
    queryKey: ["me-stats", userId],
    queryFn: () => userApi.stats(),
    staleTime: 60_000,
    enabled: signedIn && !!userId,
  });
  const historyItems = useHistory((s) => s.items);
  const loadHistory = useHistory((s) => s.load);
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const streak = useMemo(() => dayStreak(historyItems), [historyItems]);
  const gam = stats.data?.gamification;
  const statsLoading =
    signedIn && !stats.data && (stats.isPending || stats.isFetching);
  const statsError = signedIn && !stats.data && stats.isError;
  const points = gam?.points ?? 0;
  const level = gam?.level ?? FALLBACK_LEVEL;
  const next = gam?.next_level ?? null;
  const progress = Math.min(1, Math.max(0, gam?.progress ?? 0));
  const badges = gam?.badges ?? [];
  const earnedBadges = badges.filter((b) => b.earned).length;
  const availablePoints = Math.max(points, avatarBestPoints);
  const currentAvatarName = avatarById(avatarId).name;
  const currentFrameName = frameById(frameId).name;

  useEffect(() => {
    if (!avatarLoaded || avatarAccountId !== userId) return;
    if (typeof gam?.points === "number") {
      useAvatar.getState().syncPoints(gam.points);
    }
  }, [avatarLoaded, avatarAccountId, userId, gam?.points]);

  const pendingProfileAction = useRef<(() => void) | null>(null);
  const goLogin = () => {
    const pending = pendingProfileAction.current;
    pendingProfileAction.current = null;
    if (pending) setPendingAuthAction(pending);
    else clearPendingAuthAction();
    navigation.navigate("Login");
  };
  const openLogin = () => {
    pendingProfileAction.current = null;
    clearPendingAuthAction();
    navigation.navigate("Login");
  };

  // Khách chỉ xem được tổng quan + trợ giúp. Các mục cần tài khoản
  // (lịch sử / đóng góp / cài đặt) thì bật modal bắt đăng nhập.
  const openHistory = () => {
    if (!requireLogin(goLogin, "xem lịch sử hoạt động")) {
      pendingProfileAction.current = () => navigation.navigate("History");
      return;
    }
    pendingProfileAction.current = null;
    navigation.navigate("History");
  };
  const openSettings = () => {
    navigation.navigate("Settings");
  };
  const openAddToilet = () => {
    setPointsGuideOpen(false);
    if (!requireLogin(goLogin, "đóng góp WC mới")) {
      pendingProfileAction.current = () => navigation.navigate("Checkin");
      return;
    }
    pendingProfileAction.current = null;
    navigation.navigate("Checkin");
  };
  const openVerify = () => {
    setPointsGuideOpen(false);
    if (!requireLogin(goLogin, "xác minh địa điểm")) {
      pendingProfileAction.current = () => navigation.navigate("NearbyMap");
      return;
    }
    pendingProfileAction.current = null;
    navigation.navigate("NearbyMap");
  };

  const logout = () => {
    useNotiDialog.getState().show({
      title: "Đăng xuất",
      body: "Bạn có chắc muốn đăng xuất?",
      actions: [
        { label: "Hủy", style: "cancel" },
        {
          label: "Đăng xuất",
          style: "danger",
          onPress: () => {
            signOut();
            navigation.replace("Login");
          },
        },
      ],
    });
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.side} />
        <Text style={styles.title}>Cá nhân</Text>
        <TouchableOpacity
          onPress={openSettings}
          hitSlop={12}
          style={styles.gearBtn}
          accessibilityRole="button"
          accessibilityLabel="Mở cài đặt"
        >
          <ArtIcon name="gear" size={26} />
        </TouchableOpacity>
      </View>

      {/* Pen Profile content: avatar / identity / stats / menu-items, pad16 gap16. */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: spacing.xl + navClear },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <HeroBanner
          source={PROFILE_COVER.source}
          height={128}
          style={styles.cover}
        />
        <View style={styles.avatarWrap}>
          <FlushyAvatar avatarId={avatarId} frameId={frameId} size={88} />
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setPickerOpen(true)}
            hitSlop={8}
            style={styles.avatarEditBtn}
            accessibilityRole="button"
            accessibilityLabel={`Đổi avatar. Đang dùng ${currentAvatarName}, khung ${currentFrameName}`}
            accessibilityHint="Mở bộ sưu tập avatar và khung"
          >
            <ArtIcon name="gallery" size={16} />
          </TouchableOpacity>
        </View>
        <View style={styles.who}>
          <Text style={styles.name}>{name || "Khách"}</Text>
          {email ? <Text style={styles.email}>{email}</Text> : null}
        </View>
        {/* Thẻ level gamification: cấp độ + streak + thanh tiến trình. */}
        <View style={styles.levelCard}>
          {!signedIn ? (
            <>
              <View style={styles.levelRow}>
                <View style={styles.levelBadge}>
                  <ArtIcon name="user" size={38} />
                </View>
                <View style={styles.levelInfo}>
                  <Text style={styles.levelName}>Khách ghé thăm</Text>
                  <Text style={styles.levelXp}>
                    Đăng nhập để tích điểm đóng góp
                  </Text>
                </View>
              </View>
              <Text style={styles.levelHint}>
                Điểm, cấp độ và huy hiệu được lưu theo tài khoản của bạn.
              </Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={openLogin}
                style={styles.pointsCta}
                accessibilityRole="button"
                accessibilityLabel="Đăng nhập để tích điểm"
              >
                <View style={styles.pointsCtaIcon}>
                  <ArtIcon name="user" size={18} />
                </View>
                <Text style={styles.pointsCtaText}>Đăng nhập để bắt đầu</Text>
                <Chevron
                  direction="right"
                  size={11}
                  color={colors.primaryDeep}
                />
              </TouchableOpacity>
            </>
          ) : statsLoading ? (
            <>
              <View style={styles.levelRow}>
                <View style={styles.levelBadge}>
                  <ArtIcon name="sprout" size={38} />
                </View>
                <View style={styles.levelInfo}>
                  <Text style={styles.levelName}>Đang tải thành tích</Text>
                  <Text style={styles.levelXp}>
                    Đang đồng bộ điểm đóng góp...
                  </Text>
                </View>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { flex: 0.001 }]} />
                <View style={{ flex: 0.999 }} />
              </View>
              <Text style={styles.levelHint}>
                Đang tải cấp độ và điểm đóng góp của bạn.
              </Text>
            </>
          ) : statsError ? (
            <>
              <View style={styles.levelRow}>
                <View style={styles.levelBadge}>
                  <ArtIcon name="sprout" size={38} />
                </View>
                <View style={styles.levelInfo}>
                  <Text style={styles.levelName}>
                    Chưa tải được thành tích
                  </Text>
                  <Text style={styles.levelXp}>
                    Kiểm tra kết nối và thử lại nhé.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => void stats.refetch()}
                style={styles.retryBtn}
                accessibilityRole="button"
                accessibilityLabel="Tải lại thành tích"
              >
                <Text style={styles.retryText}>Thử lại</Text>
              </TouchableOpacity>
            </>
          ) : gam ? (
            <>
              <View style={styles.levelRow}>
                <View style={styles.levelBadge}>
                  <ArtIcon
                    name={gamificationIcon(level.icon, "sprout")}
                    size={38}
                  />
                </View>
                <View style={styles.levelInfo}>
                  <Text style={styles.levelName}>{level.name}</Text>
                  <Text style={styles.levelXp}>{points} điểm đóng góp</Text>
                </View>
                {streak > 0 && (
                  <View
                    style={styles.streak}
                    accessibilityLabel={`Chuỗi ${streak} ngày`}
                  >
                    <ArtIcon name="checkin" size={16} />
                    <Text style={styles.streakText}>{streak} ngày</Text>
                  </View>
                )}
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { flex: progress }]} />
                <View style={{ flex: Math.max(1 - progress, 0.001) }} />
              </View>
              <Text style={styles.levelHint}>
                {next
                  ? `Còn ${gam.points_to_next ?? 0} điểm nữa để lên ${next.name}!`
                  : `Bạn đã đạt cấp ${level.name} — cộng đồng cảm ơn bạn!`}
              </Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setPointsGuideOpen(true)}
                style={styles.pointsCta}
                accessibilityRole="button"
                accessibilityLabel="Gợi ý cách tăng điểm đóng góp"
                accessibilityHint="Mở các cách kiếm thêm điểm"
              >
                <View style={styles.pointsCtaIcon}>
                  <ArtIcon name="star" size={18} />
                </View>
                <Text style={styles.pointsCtaText}>Gợi ý cách tăng điểm</Text>
                <Chevron
                  direction="right"
                  size={11}
                  color={colors.primaryDeep}
                />
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.levelRow}>
                <View style={styles.levelBadge}>
                  <ArtIcon name="sprout" size={38} />
                </View>
                <View style={styles.levelInfo}>
                  <Text style={styles.levelName}>Chưa có thành tích</Text>
                  <Text style={styles.levelXp}>
                    Thử tải lại để xem cấp độ của bạn.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => void stats.refetch()}
                style={styles.retryBtn}
                accessibilityRole="button"
                accessibilityLabel="Tải lại thành tích"
              >
                <Text style={styles.retryText}>Thử lại</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <ArtIcon name="star" size={28} />
            {statsLoading ? (
              <ActivityIndicator
                size="small"
                color={colors.primary}
                style={styles.statSpinner}
              />
            ) : (
              <Text style={styles.statValue}>
                {signedIn && !statsError && stats.data
                  ? String(stats.data.reviews ?? 0)
                  : "–"}
              </Text>
            )}
            <Text style={styles.statLabel}>Đánh giá</Text>
          </View>
          <View style={styles.stat}>
            <ArtIcon name="plus" size={28} />
            {statsLoading ? (
              <ActivityIndicator
                size="small"
                color={colors.primary}
                style={styles.statSpinner}
              />
            ) : (
              <Text style={styles.statValue}>
                {signedIn && !statsError && stats.data
                  ? String(stats.data.contributions ?? 0)
                  : "–"}
              </Text>
            )}
            <Text style={styles.statLabel}>Đóng góp</Text>
          </View>
          <View style={styles.stat}>
            <ArtIcon name="heart" size={28} />
            <Text style={styles.statValue}>{favCount}</Text>
            <Text style={styles.statLabel}>Yêu thích</Text>
          </View>
        </View>
        {badges.length > 0 ? (
          <View style={styles.badgeCard}>
            <View style={styles.badgeHead}>
              <View style={styles.badgeTitleRow}>
                <ArtIcon name="trophy" size={22} />
                <Text style={styles.badgeTitle}>Huy hiệu</Text>
              </View>
              <Text style={styles.badgeCount}>
                {earnedBadges}/{badges.length} đã đạt
              </Text>
            </View>
            <View style={styles.badgeGrid}>
              {badges.map((b) => (
                <View
                  key={b.code}
                  style={[styles.badgeTile, b.earned && styles.badgeTileEarned]}
                >
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.badgeIcon,
                        b.earned && styles.badgeIconEarned,
                      ]}
                    >
                      <ArtIcon
                        name={gamificationIcon(b.icon, "star")}
                        size={28}
                        style={!b.earned ? styles.badgeIconLocked : undefined}
                      />
                    </View>
                    <View style={styles.badgeBody}>
                      <Text
                        style={[
                          styles.badgeName,
                          !b.earned && styles.badgeNameLocked,
                        ]}
                        numberOfLines={2}
                      >
                        {b.name}
                      </Text>
                      <Text style={styles.badgeStatus}>
                        {b.earned ? "Đã đạt" : `${b.current}/${b.target}`}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.badgeDesc} numberOfLines={2}>
                    {b.description}
                  </Text>
                  <View style={styles.badgeTrack}>
                    <View
                      style={[
                        styles.badgeFill,
                        { flex: Math.max(b.progress, 0.001) },
                        !b.earned && styles.badgeFillLocked,
                      ]}
                    />
                    <View style={{ flex: Math.max(1 - b.progress, 0.001) }} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
        <View style={styles.menu}>
          <MenuItem
            icon="store"
            label="Góc tiện ích"
            onPress={() => navigation.navigate("AffiliateDiscover")}
          />
          <MenuItem
            icon="trophy"
            label="Bảng xếp hạng"
            onPress={() => navigation.navigate("Leaderboard")}
          />
          <MenuItem
            icon="clock"
            label="Lịch sử hoạt động"
            onPress={openHistory}
          />
          <MenuItem
            icon="question"
            label="Trợ giúp & hỗ trợ"
            onPress={() => navigation.navigate("Help")}
          />
          {signedIn ? (
            <MenuItem icon="logout" label="Đăng xuất" danger onPress={logout} />
          ) : (
            <MenuItem icon="user" label="Đăng nhập" onPress={openLogin} />
          )}
        </View>
      </ScrollView>
      <AvatarPickerModal
        visible={pickerOpen}
        points={availablePoints}
        onClose={() => setPickerOpen(false)}
      />
      <PointsGuideSheet
        visible={pointsGuideOpen}
        summary={gam}
        loading={stats.isPending && !gam}
        signedIn={signedIn}
        onAddToilet={openAddToilet}
        onVerify={openVerify}
        onClose={() => setPointsGuideOpen(false)}
      />
    </View>
  );
}

function MenuItem({
  label,
  icon,
  danger,
  onPress,
}: {
  label: string;
  icon: ArtIconName;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={styles.item}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.itemIcon, danger && styles.itemIconDanger]}>
        <ArtIcon name={icon} size={26} />
      </View>
      <Text style={[styles.itemLabel, danger && styles.itemDanger]}>
        {label}
      </Text>
      <Chevron direction="right" size={13} color={colors.primary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  side: { width: 44 },
  title: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  gearBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  // Kawaii content: avatar teal-ring + stats là 3 toy cards pastel.
  scroll: { flex: 1, minWidth: 0 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    gap: spacing.lg,
    alignItems: "center",
    flexGrow: 1,
    minWidth: 0,
  },
  cover: { alignSelf: "stretch" },
  avatarWrap: {
    marginTop: -78,
    width: 132,
    height: 132,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarEditBtn: {
    position: "absolute",
    right: 2,
    bottom: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  who: { gap: 4, alignItems: "center", minWidth: 0, alignSelf: "stretch" },
  name: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
    flexShrink: 1,
  },
  email: {
    fontSize: 13,
    color: colors.body,
    fontFamily: fonts.regular,
    textAlign: "center",
    flexShrink: 1,
  },
  // Thẻ level: tile mint + badge emoji + streak lửa + thanh tiến trình.
  levelCard: {
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 12,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  levelRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  levelBadge: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: colors.mintBg,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  levelInfo: { flex: 1, minWidth: 0, gap: 2 },
  levelName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  levelXp: { fontSize: 12, lineHeight: 16, fontFamily: fonts.semiBold, color: colors.primaryDeep },
  streak: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.sunny,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.amberLine,
  },
  streakText: { fontSize: 14, lineHeight: 18, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.amber },
  track: {
    flexDirection: "row",
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.accentSoft,
    overflow: "hidden",
  },
  fill: { backgroundColor: colors.primary, borderRadius: 6 },
  levelHint: { fontSize: 12, lineHeight: 16, fontFamily: fonts.regular, color: colors.body },
  pointsCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
  },
  pointsCtaIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  pointsCtaText: {
    flex: 1,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
  retryBtn: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
  },
  retryText: {
    color: colors.surface,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
  },
  stats: {
    flexDirection: "row",
    alignSelf: "stretch",
    gap: 12,
    minWidth: 0,
  },
  stat: {
    alignItems: "center",
    gap: 4,
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 16,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  statValue: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  // Chỗ chờ số liệu cao bằng dòng statValue để layout không nhảy.
  statSpinner: { height: 26 },
  statLabel: { fontSize: 12, color: colors.body, fontFamily: fonts.medium },
  badgeCard: {
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 12,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  badgeHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  badgeTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  badgeTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  badgeCount: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.muted,
  },
  badgeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  badgeTile: {
    width: "48%",
    backgroundColor: colors.canvas,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 10,
    gap: 6,
  },
  badgeTileEarned: {
    backgroundColor: colors.surfaceTint,
    borderColor: outline.aqua30,
  },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  badgeIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  badgeIconEarned: {
    backgroundColor: colors.sunny,
    borderColor: colors.amberLine,
  },
  badgeIconLocked: { opacity: 0.4 },
  badgeBody: { flex: 1, minWidth: 0, gap: 1 },
  badgeName: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  badgeNameLocked: { color: colors.body },
  badgeStatus: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  badgeDesc: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  badgeTrack: {
    flexDirection: "row",
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accentSoft,
    overflow: "hidden",
  },
  badgeFill: { backgroundColor: colors.primary, borderRadius: 3 },
  badgeFillLocked: { backgroundColor: colors.muted },
  menu: {
    gap: 12,
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 8,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 8,
    minHeight: 52,
    minWidth: 0,
    gap: spacing.md,
    borderRadius: 16,
  },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  itemIconDanger: { backgroundColor: colors.roseBg },
  itemLabel: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  itemDanger: { color: colors.errorText },
});
