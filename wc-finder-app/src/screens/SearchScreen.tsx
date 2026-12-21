import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { PlaceRow } from "../components/PlaceRow";
import { PillButton } from "../components/ui";
import { BackButton, GearGlyph, SearchGlyph } from "../components/icons";
import { SEARCH_ART } from "../assets/screenArt";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import type { RootStackParamList } from "../navigation/types";
import { useHistory } from "../stores/history";
import { useMapStore } from "../stores/mapStore";
import type { NearbyToilet } from "../types";
import { SEARCH_MAX, sanitizeText } from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SearchScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, "Search">>();
  // Mở từ Lịch sử thì điền sẵn từ khóa (re-run search 1 tap).
  const [q, setQ] = useState(route.params?.q ?? "");
  // Search text xử lý phía BE (Elasticsearch: bỏ dấu, khớp cụm từ trong
  // tên/địa chỉ, không giới hạn bán kính; fallback ILIKE). Debounce 300ms.
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const {
    items,
    total,
    isLoading,
    isFetching,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useNearbyToilets(debouncedQ.trim() || undefined);
  // Chỉ quay spinner khi người dùng thực sự kéo làm mới; refetch nền
  // (focus lại, đổi filter...) không được làm spinner hiện giữa màn.
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const onPullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await refetch();
    } finally {
      setPullRefreshing(false);
    }
  }, [refetch]);
  const historyItems = useHistory((s) => s.items);

  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => <PlaceRow toilet={item} />,
    [],
  );

  // Smarter search: không bao giờ để màn hình trắng — gợi ý + lịch sử.
  const recentSearches = useMemo(
    () =>
      historyItems
        .filter((h) => h.type === "search")
        .slice(0, 4),
    [historyItems],
  );
  const popular = useMemo(() => items.slice(0, 3), [items]);
  const showSuggest = debouncedQ.trim().length === 0;
  // Gợi ý đầu trang đã hiện top-3 -> list bên dưới bắt đầu từ mục thứ 4
  // để không lặp lại đúng 3 card đó.
  const visibleItems = useMemo(
    () =>
      showSuggest
        ? items.filter((t) => !popular.some((p) => p.id === t.id))
        : items,
    [items, popular, showSuggest],
  );

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>Kết quả tìm kiếm</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.search}>
        <SearchGlyph size={18} color={colors.primary} />
        <TextInput
          style={styles.input}
          placeholder="Tìm kiếm nhà vệ sinh gần bạn"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
          autoFocus
          returnKeyType="search"
          maxLength={SEARCH_MAX}
          onSubmitEditing={() => {
            const keyword = sanitizeText(q, SEARCH_MAX);
            if (keyword) {
              useHistory.getState().log("search", `Tìm kiếm "${keyword}"`);
            }
          }}
        />
      </View>

      <View style={styles.countRow}>
        <Text style={styles.count}>
          {isLoading && items.length === 0
            ? "Đang tìm WC sạch quanh bạn..."
            : q.trim()
              ? total > items.length
                ? `${items.length}/${total} kết quả`
                : `${items.length} kết quả`
              : total > items.length
                ? `${items.length}/${total} địa điểm gần bạn`
                : `${items.length} địa điểm gần bạn`}
        </Text>
        {/* Đang tìm từ khoá mới nhưng vẫn hiện kết quả cũ (placeholder):
            hiện spinner nhỏ thay vì để user tưởng kết quả đã cập nhật. */}
        {isFetching && !isLoading && !isFetchingNextPage && !pullRefreshing && q.trim() ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : null}
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : isError ? (
        <View style={styles.noResult}>
          <View style={styles.noResultEmoji}>
            <GearGlyph size={40} color={colors.body} />
          </View>
          <Text style={styles.noResultTitle}>Tải danh sách thất bại</Text>
          <Text style={styles.noResultDesc}>
            Kiểm tra mạng rồi thử lại nhé.
          </Text>
          <PillButton
            title="Thử lại"
            onPress={() => refetch()}
            accessibilityLabel="Thử tải lại"
          />
        </View>
      ) : (
        <FlatList
          data={visibleItems}
          keyExtractor={(t) => t.id}
          renderItem={renderPlaceRow}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          refreshControl={
            <RefreshControl
              refreshing={pullRefreshing}
              onRefresh={onPullRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          contentContainerStyle={styles.list}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) fetchNextPage();
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            isFetchingNextPage ? (
              <View style={styles.footer}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : null
          }
          ListHeaderComponent={
            showSuggest ? (
              <View style={styles.suggest}>
                {recentSearches.length > 0 && (
                  <View style={styles.suggestGroup}>
                    <Text style={styles.suggestTitle}>Tìm gần đây</Text>
                    <View style={styles.suggestChips}>
                      {recentSearches.map((h) => (
                        <TouchableOpacity
                          key={h.id}
                          style={styles.suggestChip}
                          onPress={() =>
                            setQ(
                              h.title.replace(/^Tìm kiếm "|"$|^Tìm theo địa chỉ "/g, "").replace(/"$/g, ""),
                            )
                          }
                        >
                          <Text style={styles.suggestChipText} numberOfLines={1}>
                            {h.title.replace(/^Tìm kiếm "|"$|^Tìm theo địa chỉ "/g, "").replace(/"$/g, "").slice(0, 24)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
                <View style={styles.suggestGroup}>
                  <Text style={styles.suggestTitle}>Gợi ý cho bạn</Text>
                  <View style={styles.suggestChips}>
                    {["Miễn phí", "Có vòi xịt", "Trung tâm thương mại", "Gần công viên"].map(
                      (s) => (
                        <TouchableOpacity
                          key={s}
                          style={[styles.suggestChip, styles.suggestChipHot]}
                          onPress={() => {
                            // "Miễn phí" là filter thật (bật + về Home xem list);
                            // còn lại là từ khóa tìm theo tên.
                            if (s === "Miễn phí") {
                              useMapStore.getState().setFilters({ free_only: true });
                              navigation.goBack();
                            } else {
                              setQ(s);
                            }
                          }}
                        >
                          <Text style={styles.suggestChipText}>{s}</Text>
                        </TouchableOpacity>
                      ),
                    )}
                  </View>
                </View>
                {popular.length > 0 && (
                  <View style={styles.suggestGroup}>
                    <Text style={styles.suggestTitle}>Được yêu thích gần đây</Text>
                    <View style={styles.popularList}>
                      {popular.map((t) => (
                        <PlaceRow key={t.id} toilet={t} />
                      ))}
                    </View>
                  </View>
                )}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.noResult}>
              <Image
                source={SEARCH_ART}
                style={styles.noResultArt}
                accessible={false}
              />
              <Text style={styles.noResultTitle}>
                {debouncedQ.trim()
                  ? `Không tìm thấy “${debouncedQ.trim().slice(0, 30)}”`
                  : "Chưa có WC quanh đây"}
              </Text>
              <Text style={styles.noResultDesc}>
                Thử từ khóa ngắn hơn, xóa bộ lọc, hoặc kéo bản đồ ra xa hơn.
              </Text>
              <PillButton title="Xóa tìm kiếm" onPress={() => setQ("")} />
            </View>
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
  title: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 999,
    height: 52,
    marginHorizontal: 16,
    paddingHorizontal: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  input: {includeFontPadding: false, textAlignVertical: "center", flex: 1, minWidth: 0, fontSize: 14, fontFamily: fonts.medium, color: colors.ink, paddingVertical: spacing.md },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingRight: 16,
  },
  count: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.body,
    marginHorizontal: 16,
    marginVertical: spacing.sm,
  },
  suggest: { gap: 16, paddingBottom: spacing.sm },
  suggestGroup: { gap: 8 },
  suggestTitle: { fontSize: 14, lineHeight: 20, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink },
  suggestChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  suggestChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: 220,
    minHeight: 44,
    justifyContent: "center",
  },
  suggestChipHot: { backgroundColor: colors.accentSoft, borderColor: outline.aqua25 },
  suggestChipText: { fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold, color: colors.primaryDark },
  popularList: { gap: spacing.md },
  list: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  footer: { paddingVertical: spacing.lg, alignItems: "center" },
  noResult: {
    alignItems: "center",
    gap: 12,
    padding: 24,
    marginTop: 24,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
  },
  noResultEmoji: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  // Mascot Flova (style app icon) — trang trí, screen reader bỏ qua.
  noResultArt: { width: 120, height: 120, borderRadius: 40 },
  noResultTitle: { fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  noResultDesc: { fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, color: colors.body, textAlign: "center" },
  center: { marginTop: spacing.xl, alignItems: "center" },
});
