import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { BackButton } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import {
  userApi,
  type LeaderboardItem,
  type LeaderboardProvince,
  type PointsRule,
} from "../services/user";
import { useSession } from "../stores/session";
import { colors, fonts, outline, spacing } from "../theme";
import type { RootStackParamList } from "../navigation/types";
import { gamificationIcon } from "../utils/gamification";

type Props = NativeStackScreenProps<RootStackParamList, "Leaderboard">;

const DEFAULT_RULES: PointsRule[] = [
  { action: "TOILET_ADDED", label: "Thêm WC mới", points: 20 },
  { action: "TOILET_VERIFIED", label: "Xác minh địa điểm", points: 10 },
];

function shortProvince(name: string): string {
  return name.replace(/^(Thành phố|Tỉnh|TP\.?)\s+/i, "").trim() || name;
}

function RankRow({ item }: { item: LeaderboardItem }) {
  const medal =
    item.rank === 1
      ? styles.rankGold
      : item.rank === 2
        ? styles.rankSilver
        : item.rank === 3
          ? styles.rankBronze
          : null;
  const initial =
    (item.display_name || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <View style={[styles.row, item.is_me && styles.rowMe]}>
      <View style={[styles.rankBubble, medal]}>
        <Text style={[styles.rankText, item.rank <= 3 && styles.rankTextTop]}>
          {item.rank}
        </Text>
      </View>
      <View style={[styles.avatar, item.is_me && styles.avatarMe]}>
        <Text style={styles.avatarText}>{initial}</Text>
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.display_name}
          {item.is_me ? " (Bạn)" : ""}
        </Text>
        <View style={styles.rowMetaLine}>
          <ArtIcon
            name={gamificationIcon(item.level.icon, "sprout")}
            size={16}
          />
          <Text style={styles.rowLevel} numberOfLines={1}>
            {item.level.name}
          </Text>
          <Text style={styles.rowDot}>·</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {item.toilets_added} WC · {item.verifications} xác minh
          </Text>
        </View>
      </View>
      <View style={styles.pointsWrap}>
        <Text style={styles.points}>{item.points}</Text>
        <Text style={styles.pointsLabel}>điểm</Text>
      </View>
    </View>
  );
}

export function LeaderboardScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const signedIn = useSession((s) => s.signedIn);
  const [provinceCode, setProvinceCode] = useState<number | undefined>(
    undefined,
  );

  const lb = useQuery({
    queryKey: ["leaderboard", provinceCode ?? "default"],
    queryFn: () => userApi.leaderboard(provinceCode),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const data = lb.data;
  const selectedCode = provinceCode ?? data?.province?.code;
  const selectedProvince =
    data?.provinces.find((p) => p.code === selectedCode) ?? null;
  const selectedName =
    selectedProvince?.name ?? data?.province?.name ?? "Toàn quốc";
  const rules = data?.points_rules?.length ? data.points_rules : DEFAULT_RULES;

  const header = (
    <View style={styles.headerBlock}>
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <ArtIcon name="trophy" size={38} />
          </View>
          <View style={styles.heroBody}>
            <Text style={styles.heroTitle}>{selectedName}</Text>
            <Text style={styles.heroSub} numberOfLines={1}>
              {data
                ? `${data.total} người đóng góp · ${selectedProvince?.points ?? 0} điểm`
                : "Bảng xếp hạng theo tỉnh/thành phố"}
            </Text>
          </View>
        </View>
        <View style={styles.rulesRow}>
          {rules.map((r) => (
            <View key={r.action} style={styles.rulePill}>
              <Text style={styles.ruleText}>
                +{r.points} · {r.label}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.provinceRow}
      >
        {(data?.provinces ?? []).map((p: LeaderboardProvince) => {
          const active = p.code === selectedCode;
          return (
            <TouchableOpacity
              key={p.code}
              onPress={() => setProvinceCode(p.code)}
              activeOpacity={0.8}
              style={[styles.provinceChip, active && styles.provinceChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Xem bảng xếp hạng ${p.name}`}
            >
              <Text
                style={[
                  styles.provinceChipText,
                  active && styles.provinceChipTextActive,
                ]}
                numberOfLines={1}
              >
                {shortProvince(p.name)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {data?.my_ranking ? (
        <View style={styles.myCard}>
          <View style={styles.myRankBubble}>
            <Text style={styles.myRankText}>#{data.my_ranking.rank}</Text>
          </View>
          <View style={styles.myBody}>
            <Text style={styles.myTitle}>Hạng của bạn tại {shortProvince(selectedName)}</Text>
            <Text style={styles.mySub}>
              {data.my_ranking.points} điểm · {data.my_ranking.level.name}
            </Text>
          </View>
          <ArtIcon
            name={gamificationIcon(data.my_ranking.level.icon, "sprout")}
            size={32}
          />
        </View>
      ) : data ? (
        <View style={styles.callout}>
          <Text style={styles.calloutTitle}>
            {signedIn
              ? `Bạn chưa có điểm tại ${shortProvince(selectedName)}`
              : "Đăng nhập để theo dõi thứ hạng của bạn"}
          </Text>
          <Text style={styles.calloutDesc}>
            {signedIn
              ? "Thêm WC mới hoặc xác minh địa điểm để xuất hiện trên bảng xếp hạng."
              : "Điểm và huy hiệu được lưu theo tài khoản của bạn."}
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate(signedIn ? "Checkin" : "Login")}
            activeOpacity={0.85}
            style={styles.calloutBtn}
            accessibilityRole="button"
          >
            <Text style={styles.calloutBtnText}>
              {signedIn ? "Thêm WC mới" : "Đăng nhập"}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {data && data.items.length > 0 ? (
        <View style={styles.listTitleRow}>
          <Text style={styles.listTitle}>Người đóng góp tích cực</Text>
          <Text style={styles.listCount}>
            {data.total > data.items.length
              ? `${data.items.length}/${data.total}`
              : `${data.total}`}
          </Text>
        </View>
      ) : null}
    </View>
  );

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
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>Bảng xếp hạng</Text>
        <View style={styles.headerSide} />
      </View>

      {lb.isPending && !data ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : lb.isError && !data ? (
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Không tải được bảng xếp hạng</Text>
          <Text style={styles.errorDesc}>
            Kiểm tra kết nối mạng rồi thử lại nhé.
          </Text>
          <TouchableOpacity
            onPress={() => void lb.refetch()}
            style={styles.retryBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={data?.items ?? []}
          keyExtractor={(item, index) =>
            `${item.rank}-${item.display_name}-${index}`
          }
          renderItem={({ item }) => <RankRow item={item} />}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <View style={styles.empty}>
              <ArtIcon name="trophy" size={56} />
              <Text style={styles.emptyTitle}>
                Chưa có đóng góp tại {shortProvince(selectedName)}
              </Text>
              <Text style={styles.emptyDesc}>
                Hãy là người đầu tiên thêm WC hoặc xác minh địa điểm tại đây
                để mở bảng xếp hạng.
              </Text>
              <TouchableOpacity
                onPress={() =>
                  navigation.navigate(signedIn ? "Checkin" : "Login")
                }
                activeOpacity={0.85}
                style={styles.emptyBtn}
                accessibilityRole="button"
              >
                <Text style={styles.emptyBtnText}>
                  {signedIn ? "Thêm WC mới" : "Đăng nhập để đóng góp"}
                </Text>
              </TouchableOpacity>
            </View>
          }
          ListFooterComponent={
            data ? (
              <Text style={styles.footNote}>
                Xếp hạng tính theo điểm đóng góp tại từng tỉnh/thành. Hòa điểm
                xếp cùng hạng.
              </Text>
            ) : null
          }
          contentContainerStyle={[
            styles.list,
            { paddingBottom: spacing.xl + Math.max(insets.bottom, 8) },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={lb.isRefetching}
              onRefresh={() => void lb.refetch()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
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
  title: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  headerSide: { width: 44 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: spacing.xl,
  },
  errorTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  errorDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  list: { paddingTop: spacing.sm },
  headerBlock: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  heroTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
    alignItems: "center",
    justifyContent: "center",
  },
  heroBody: { flex: 1, minWidth: 0, gap: 2 },
  heroTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  heroSub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.body,
  },
  rulesRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  rulePill: {
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  ruleText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  provinceRow: { gap: spacing.sm, paddingVertical: 2 },
  provinceChip: {
    minHeight: 40,
    maxWidth: 190,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  provinceChipActive: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  provinceChipText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  provinceChipTextActive: { color: colors.surface },
  myCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.accentSoft,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: outline.aqua35,
    padding: spacing.md,
  },
  myRankBubble: {
    minWidth: 52,
    height: 44,
    paddingHorizontal: 8,
    borderRadius: 15,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  myRankText: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.surface,
  },
  myBody: { flex: 1, minWidth: 0, gap: 2 },
  myTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  mySub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  callout: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
    gap: 6,
  },
  calloutTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  calloutDesc: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  calloutBtn: {
    alignSelf: "flex-start",
    marginTop: 4,
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: 999,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  calloutBtnText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  listTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  listTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  listCount: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.muted,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowMe: {
    backgroundColor: colors.surfaceTint,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  rankBubble: {
    width: 32,
    height: 32,
    borderRadius: 12,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  rankGold: { backgroundColor: colors.sunny },
  rankSilver: { backgroundColor: "#E8EEF3" },
  rankBronze: { backgroundColor: colors.peach },
  rankText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.body,
  },
  rankTextTop: { color: colors.ink },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.chip,
    borderWidth: 1,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarMe: { backgroundColor: colors.aqua },
  avatarText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  rowMetaLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  rowLevel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
    flexShrink: 0,
  },
  rowDot: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.muted,
  },
  rowMeta: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  pointsWrap: { alignItems: "flex-end", flexShrink: 0 },
  points: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  pointsLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.medium,
    color: colors.muted,
  },
  empty: {
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
  },
  emptyTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  emptyDesc: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  emptyBtn: {
    marginTop: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: 999,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyBtnText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  footNote: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.muted,
    textAlign: "center",
  },
});
