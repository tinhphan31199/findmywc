import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { BackButton } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { leaderboardBgArt } from "../assets/leaderboardBgSource";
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
import { requireLogin } from "../utils/requireAuth";

type Props = NativeStackScreenProps<RootStackParamList, "Leaderboard">;

const DEFAULT_RULES: PointsRule[] = [
  { action: "TOILET_ADDED", label: "Thêm WC mới", points: 20 },
  { action: "TOILET_VERIFIED", label: "Xác minh địa điểm", points: 10 },
];

function shortProvince(name: string): string {
  return name.replace(/^(Thành phố|Tỉnh|TP\.?)\s+/i, "").trim() || name;
}

function foldText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function initials(value: string): string {
  return foldText(shortProvince(value))
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("");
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
  const bg = leaderboardBgArt(item.rank);
  const topTone =
    item.rank === 1
      ? styles.rowGold
      : item.rank === 2
        ? styles.rowSilver
        : item.rank === 3
          ? styles.rowBronze
          : null;
  const initial =
    (item.display_name || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <View style={[styles.row, bg && styles.rowTop, topTone, item.is_me && styles.rowMe]}>
      {bg ? (
        <View pointerEvents="none" style={styles.rowBgClip}>
          <Image
            source={bg.source}
            style={styles.rowBgImg}
            resizeMode="cover"
            accessible={false}
          />
          <View style={styles.rowBgVeil} />
        </View>
      ) : null}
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
      <View style={[styles.pointsWrap, bg && styles.pointsWrapTop]}>
        <Text style={styles.points}>{item.points}</Text>
        <Text style={styles.pointsLabel}>điểm</Text>
      </View>
    </View>
  );
}

export function LeaderboardScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const signedIn = useSession((s) => s.signedIn);
  const [provinceCode, setProvinceCode] = useState<number | null>(null);
  const [query, setQuery] = useState("");

  const lb = useQuery({
    queryKey: ["leaderboard", provinceCode ?? "national"],
    queryFn: () => userApi.leaderboard(provinceCode ?? undefined),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const data = lb.data;
  const switching = lb.isFetching && lb.isPlaceholderData;
  const isNational = provinceCode === null;
  const provinces = data?.provinces ?? [];
  const selectedProvince = isNational
    ? null
    : provinces.find((p) => p.code === provinceCode) ?? null;
  const selectedName = isNational
    ? "Toàn quốc"
    : selectedProvince?.name ?? data?.province?.name ?? "Tỉnh/thành";
  const selectedPoints = isNational
    ? data?.total_points ??
      provinces.reduce((sum, p) => sum + p.points, 0)
    : selectedProvince?.points ?? 0;
  const rules = data?.points_rules?.length ? data.points_rules : DEFAULT_RULES;

  const trimmedQuery = query.trim();
  const rawFoldedQuery = foldText(trimmedQuery);
  const foldedQuery =
    rawFoldedQuery.replace(/^(?:tp\.?\s*|thanh pho\s+|tinh\s+)/, "") ||
    rawFoldedQuery;
  const searching = trimmedQuery.length > 0;
  const matches = foldedQuery
    ? provinces.filter(
        (p) =>
          foldText(p.name).includes(foldedQuery) ||
          foldText(shortProvince(p.name)).includes(foldedQuery) ||
          initials(p.name).includes(foldedQuery),
      )
    : [];
  const visibleMatches = matches.slice(0, 8);

  function selectProvince(code: number | null) {
    Keyboard.dismiss();
    setQuery("");
    setProvinceCode(code);
  }

  const openAddToilet = () => {
    if (
      !requireLogin(
        () => navigation.navigate("Login"),
        "đóng góp WC mới",
        () => navigation.navigate("Checkin"),
      )
    )
      return;
    navigation.navigate("Checkin");
  };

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
              {switching
                ? "Đang tải bảng xếp hạng..."
                : data
                  ? `${data.total} người đóng góp · ${selectedPoints} điểm`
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

      <View style={styles.searchBox}>
        <ArtIcon name="pin" size={18} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Tìm tỉnh/thành phố..."
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          selectionColor={colors.primary}
          accessibilityLabel="Tìm tỉnh hoặc thành phố"
        />
        {query.length > 0 ? (
          <TouchableOpacity
            onPress={() => setQuery("")}
            activeOpacity={0.8}
            style={styles.searchClear}
            accessibilityRole="button"
            accessibilityLabel="Xóa tìm kiếm"
            hitSlop={8}
          >
            <Text style={styles.searchClearText}>×</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {searching ? (
        <View style={styles.searchResults}>
          {visibleMatches.length > 0 ? (
            <>
              <Text style={styles.resultLabel}>Tỉnh/thành phù hợp</Text>
              {visibleMatches.map((p) => {
                const active = p.code === provinceCode;
                return (
                  <TouchableOpacity
                    key={p.code}
                    onPress={() => selectProvince(p.code)}
                    activeOpacity={0.8}
                    style={[styles.resultRow, active && styles.resultRowActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Xem bảng xếp hạng ${p.name}`}
                  >
                    <View style={styles.resultIcon}>
                      <ArtIcon name="pin" size={18} />
                    </View>
                    <View style={styles.resultBody}>
                      <Text style={styles.resultName} numberOfLines={1}>
                        {shortProvince(p.name)}
                      </Text>
                      <Text style={styles.resultMeta} numberOfLines={1}>
                        {p.points} điểm · {p.contributions} đóng góp
                      </Text>
                    </View>
                    {active ? (
                      <View style={styles.resultActiveBadge}>
                        <Text style={styles.resultActiveText}>Đang xem</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
              {matches.length > visibleMatches.length ? (
                <Text style={styles.resultMore}>
                  Còn {matches.length - visibleMatches.length} tỉnh/thành khác
                  — gõ thêm để lọc
                </Text>
              ) : null}
            </>
          ) : (
            <View style={styles.resultEmpty}>
              <Text style={styles.resultEmptyTitle}>
                Không tìm thấy tỉnh/thành phù hợp
              </Text>
              <Text style={styles.resultEmptyDesc}>
                Thử tên khác hoặc xóa tìm kiếm để chọn lại.
              </Text>
            </View>
          )}
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.provinceRow}
        >
          <TouchableOpacity
            onPress={() => selectProvince(null)}
            activeOpacity={0.8}
            style={[
              styles.provinceChip,
              isNational && styles.provinceChipActive,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: isNational }}
            accessibilityLabel="Xem bảng xếp hạng tổng toàn quốc"
          >
            <Text
              style={[
                styles.provinceChipText,
                isNational && styles.provinceChipTextActive,
              ]}
              numberOfLines={1}
            >
              Toàn quốc
            </Text>
          </TouchableOpacity>
          {provinces.map((p: LeaderboardProvince) => {
            const active = !isNational && p.code === provinceCode;
            return (
              <TouchableOpacity
                key={p.code}
                onPress={() => selectProvince(p.code)}
                activeOpacity={0.8}
                style={[
                  styles.provinceChip,
                  active && styles.provinceChipActive,
                ]}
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
      )}

      {switching ? (
        <View style={styles.loadingStrip}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.loadingStripText}>
            Đang tải bảng xếp hạng...
          </Text>
        </View>
      ) : null}

      {!switching && data?.my_ranking ? (
        <View style={styles.myCard}>
          <View style={styles.myRankBubble}>
            <Text style={styles.myRankText}>#{data.my_ranking.rank}</Text>
          </View>
          <View style={styles.myBody}>
            <Text style={styles.myTitle}>
              {isNational
                ? "Hạng của bạn toàn quốc"
                : `Hạng của bạn tại ${shortProvince(selectedName)}`}
            </Text>
            <Text style={styles.mySub}>
              {data.my_ranking.points} điểm · {data.my_ranking.level.name}
            </Text>
          </View>
          <ArtIcon
            name={gamificationIcon(data.my_ranking.level.icon, "sprout")}
            size={32}
          />
        </View>
      ) : !switching && data ? (
        <View style={styles.callout}>
          <Text style={styles.calloutTitle}>
            {signedIn
              ? isNational
                ? "Bạn chưa có điểm trên bảng xếp hạng tổng"
                : `Bạn chưa có điểm tại ${shortProvince(selectedName)}`
              : "Đăng nhập để theo dõi thứ hạng của bạn"}
          </Text>
          <Text style={styles.calloutDesc}>
            {signedIn
              ? "Thêm WC mới hoặc xác minh địa điểm để xuất hiện trên bảng xếp hạng."
              : "Điểm và huy hiệu được lưu theo tài khoản của bạn."}
          </Text>
          <TouchableOpacity
            onPress={openAddToilet}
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

      {!switching && data && data.items.length > 0 ? (
        <View style={styles.listTitleRow}>
          <Text style={styles.listTitle} numberOfLines={1}>
            {isNational
              ? "Người đóng góp tích cực toàn quốc"
              : "Người đóng góp tích cực"}
          </Text>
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
          data={switching ? [] : data?.items ?? []}
          keyExtractor={(item, index) =>
            `${item.rank}-${item.display_name}-${index}`
          }
          renderItem={({ item }) => <RankRow item={item} />}
          ListHeaderComponent={header}
          ListEmptyComponent={
            switching ? null : (
              <View style={styles.empty}>
                <ArtIcon name="trophy" size={56} />
                <Text style={styles.emptyTitle}>
                  {isNational
                    ? "Chưa có đóng góp nào trên toàn quốc"
                    : `Chưa có đóng góp tại ${shortProvince(selectedName)}`}
                </Text>
                <Text style={styles.emptyDesc}>
                  {isNational
                    ? "Hãy là người đầu tiên thêm WC hoặc xác minh địa điểm để mở bảng xếp hạng tổng."
                    : "Hãy là người đầu tiên thêm WC hoặc xác minh địa điểm tại đây để mở bảng xếp hạng."}
                </Text>
                <TouchableOpacity
                  onPress={openAddToilet}
                  activeOpacity={0.85}
                  style={styles.emptyBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.emptyBtnText}>
                    {signedIn ? "Thêm WC mới" : "Đăng nhập để đóng góp"}
                  </Text>
                </TouchableOpacity>
              </View>
            )
          }
          ListFooterComponent={
            data && !switching ? (
              <Text style={styles.footNote}>
                {isNational
                  ? "Xếp hạng tổng tính theo toàn bộ điểm đóng góp trên cả nước. Hòa điểm xếp cùng hạng."
                  : "Xếp hạng tính theo điểm đóng góp tại từng tỉnh/thành. Hòa điểm xếp cùng hạng."}
              </Text>
            ) : null
          }
          contentContainerStyle={[
            styles.list,
            { paddingBottom: spacing.xl + Math.max(insets.bottom, 8) },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl
              refreshing={lb.isRefetching && !switching}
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
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  searchInput: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 0,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
    color: colors.ink,
  },
  searchClear: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  searchClearText: {
    fontSize: 18,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.body,
  },
  searchResults: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.sm,
    gap: 4,
  },
  resultLabel: {
    paddingHorizontal: spacing.sm,
    paddingTop: 4,
    paddingBottom: 2,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.body,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "transparent",
  },
  resultRowActive: {
    backgroundColor: colors.accentSoft,
    borderColor: outline.aqua35,
  },
  resultIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  resultBody: { flex: 1, minWidth: 0, gap: 1 },
  resultName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  resultMeta: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.medium,
    color: colors.body,
  },
  resultActiveBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
  },
  resultActiveText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  resultMore: {
    paddingHorizontal: spacing.sm,
    paddingTop: 2,
    paddingBottom: 4,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  resultEmpty: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    alignItems: "center",
    gap: 4,
  },
  resultEmptyTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    textAlign: "center",
  },
  resultEmptyDesc: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  loadingStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  loadingStripText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.body,
  },
  provinceRow: { gap: spacing.sm, paddingVertical: 2 },
  provinceChip: {
    minHeight: 44,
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
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  calloutBtnText: {
    fontSize: 14,
    lineHeight: 20,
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
    flex: 1,
    paddingRight: spacing.sm,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  listCount: {
    flexShrink: 0,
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
  rowTop: { backgroundColor: colors.surface },
  rowGold: { borderColor: "#EBC97B" },
  rowSilver: { borderColor: "#CBD9E6" },
  rowBronze: { borderColor: "#E7B794" },
  rowBgClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 19,
    overflow: "hidden",
  },
  rowBgImg: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  rowBgVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.12)",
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
  pointsWrapTop: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.95)",
  },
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
    backgroundColor: colors.primaryDark,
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
