import { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { NotiList } from "../components/Noti";
import { BOTTOM_NAV_HEIGHT } from "../components/BottomNav";
import { EmptyArtCard } from "../components/EmptyArtCard";
import { ArtIcon } from "../components/ArtIcon";
import { NOTIFICATIONS_EMPTY_BG } from "../assets/emptyBgSource";
import { useNotifications } from "../stores/notifications";
import { useSession } from "../stores/session";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, outline, spacing } from "../theme";
import { requireLogin } from "../utils/requireAuth";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  // Mọi thông báo thật đều đọc từ store trung tâm.
  const items = useNotifications((s) => s.items);
  const markRead = useNotifications((s) => s.markRead);
  const markAllRead = useNotifications((s) => s.markAllRead);
  const setTabMain = useSession((s) => s.setTab);
  const unread = items.reduce((n, i) => n + (i.unread ? 1 : 0), 0);
  // Segment Tất cả/Chưa đọc + chưa đọc lên trước.
  const [tab, setTab] = useState<"all" | "unread">("all");
  const visible = useMemo(
    () =>
      [...items]
        .sort((a, b) => Number(b.unread) - Number(a.unread))
        .filter((n) => tab === "all" || n.unread),
    [items, tab],
  );

  // Tap noti: markRead + deep-link Detail nếu có toiletId.
  const handlePress = (n: { id: string; toiletId?: string }) => {
    markRead(n.id);
    if (n.toiletId) navigation.navigate("Detail", { id: n.toiletId });
  };

  // Đồng bộ với tab Cá nhân: Cài đặt cần tài khoản.
  const openSettings = () => {
    if (!requireLogin(() => navigation.navigate("Login"), "mở cài đặt")) return;
    navigation.navigate("Settings");
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          // Đáy khung dừng ở mép trên BottomNav (nav là overlay).
          paddingBottom: BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8),
        },
      ]}
    >
      <View style={styles.header}>
        <View style={{ width: 44 }} />
        <Text style={styles.title}>Thông báo</Text>
        <TouchableOpacity
          onPress={openSettings}
          hitSlop={8}
          style={styles.gearBtn}
          accessibilityLabel="Mở cài đặt"
        >
          <ArtIcon name="gear" size={26} />
        </TouchableOpacity>
      </View>

      {/* Tổng quan tự tin: N chưa đọc + nút dọn dẹp một chạm. */}
      {unread > 0 ? (
        <View style={styles.summary}>
          <View style={styles.summaryDot} />
          <Text style={styles.summaryText}>
            {unread} thông báo mới ✨
          </Text>
          <TouchableOpacity
            onPress={markAllRead}
            activeOpacity={0.7}
            style={styles.readAll}
            accessibilityLabel="Đánh dấu tất cả đã đọc"
          >
            <Text style={styles.readAllText}>Đọc hết</Text>
          </TouchableOpacity>
        </View>
      ) : items.length > 0 ? (
        <View style={styles.summaryCalm}>
          <Text style={styles.summaryCalmText}>🎉 Mọi thứ đã đọc xong!</Text>
        </View>
      ) : null}
      {items.length > 0 && (
        <View style={styles.segRow}>
          {(["all", "unread"] as const).map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setTab(t)}
              style={[styles.seg, tab === t && styles.segOn]}
              accessibilityLabel={t === "all" ? "Tất cả thông báo" : "Chưa đọc"}
            >
              <Text style={[styles.segText, tab === t && styles.segTextOn]}>
                {t === "all" ? "Tất cả" : `Chưa đọc${unread > 0 ? ` (${unread})` : ""}`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {items.length === 0 ? (
        <EmptyArtCard
          artUri={NOTIFICATIONS_EMPTY_BG.uri}
          title="Chưa có thông báo nào"
          desc="WC mới, đánh giá và cập nhật sẽ hiện ở đây. Quay lại sau nhé!"
          ctaTitle="Khám phá ngay"
          ctaIcon="compass"
          onPressCta={() => setTabMain("home")}
        />
      ) : (
        <NotiList
          data={visible}
          onPress={handlePress}
          emptyText={tab === "unread" ? "Không còn thông báo chưa đọc. 🎉" : undefined}
        />
      )}
    </View>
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
  title: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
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
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  // Dải tổng quan: mint khi có mới, chữ calm khi đã đọc hết (Peak-End).
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua35,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
  },
  summaryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    flexShrink: 0,
  },
  summaryText: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  summaryCalm: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    minHeight: 48,
    justifyContent: "center",
  },
  summaryCalmText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.body,
    textAlign: "center",
  },
  readAll: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.aqua35,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
  },
  readAllText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  // Segment Tất cả/Chưa đọc.
  segRow: { flexDirection: "row", gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.sm },
  seg: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  segOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  segText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  segTextOn: { color: colors.surface, fontFamily: fonts.bold },
});
