import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { PlaceRow } from "../components/PlaceRow";
import { PlacePickerSheet } from "../components/PlacePickerSheet";
import { ArtButton } from "../components/ArtButton";
import { BackButton, Chevron, XMark } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { ArtTile } from "../components/ArtTile";
import { SEARCH_EMPTY_ART } from "../assets/slideArtSource";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import type { RootStackParamList } from "../navigation/types";
import { useConnectivity } from "../stores/connectivity";
import { useHistory } from "../stores/history";
import { useMapStore } from "../stores/mapStore";
import { useSettings } from "../stores/settings";
import type { NearbyToilet, ResolvedPlace } from "../types";
import { timeAgo } from "../utils/format";
import { SEARCH_MAX, sanitizeText } from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SearchScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, "Search">>();
  // Mở từ Lịch sử thì điền sẵn từ khóa (re-run search 1 tap).
  const [q, setQ] = useState(route.params?.q ?? "");
  // Search text xử lý phía BE: địa danh được resolve toạ độ để trả WC
  // quanh vị trí đó; từ khóa còn lại khớp ES/ILIKE trên tên, địa chỉ,
  // phường xã, địa danh. Debounce 300ms.
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const queryText = debouncedQ.trim();
  // Địa điểm user chọn khi có nhiều kết quả trùng tên; reset theo từ khóa.
  const [pick, setPick] = useState<{
    query: string;
    place: ResolvedPlace;
  } | null>(null);
  const activePick = pick && pick.query === queryText ? pick.place : null;
  const [pickerOpen, setPickerOpen] = useState(false);
  const {
    items,
    total,
    place,
    places,
    isPlaceholderData,
    isLoading,
    isFetching,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    offline,
    offlineCachedAt,
    offlineTotalSaved,
  } = useNearbyToilets(queryText || undefined, activePick);
  // Giữ danh sách ứng viên trong lúc tải lại sau khi đổi địa điểm để nút
  // "N địa điểm" không nhấp nháy; chỉ nhận list mới khi query đã xong.
  const [placeChoices, setPlaceChoices] = useState<{
    query: string;
    places: ResolvedPlace[];
  }>({ query: "", places: [] });
  useEffect(() => {
    if (!isPlaceholderData && queryText && places.length > 0) {
      setPlaceChoices({ query: queryText, places });
    }
  }, [isPlaceholderData, places, queryText]);
  const choices = useMemo(() => {
    if (!queryText) return [];
    if (!isPlaceholderData && places.length > 0) return places;
    if (placeChoices.query === queryText && placeChoices.places.length > 0) {
      return placeChoices.places;
    }
    return places;
  }, [queryText, isPlaceholderData, places, placeChoices]);
  const openPicker = useCallback(() => {
    Keyboard.dismiss();
    setPickerOpen(true);
  }, []);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const handlePickPlace = useCallback(
    (p: ResolvedPlace) => {
      setPick({ query: queryText, place: p });
      setPickerOpen(false);
    },
    [queryText],
  );
  const online = useConnectivity((s) => s.online);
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
  const filters = useMapStore((s) => s.filters);
  const setFilters = useMapStore((s) => s.setFilters);
  const resetFilters = useMapStore((s) => s.resetFilters);
  const defaultRadius = useSettings((s) => s.defaultRadius);

  const hasActiveFilters = Boolean(
    filters.free_only ||
    filters.open_now ||
    filters.wheelchair ||
    filters.gender ||
    filters.toilet_type ||
    (filters.sort && filters.sort !== "smart") ||
    (filters.radius != null && filters.radius !== defaultRadius),
  );

  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => <PlaceRow toilet={item} />,
    [],
  );

  // Smarter search: không bao giờ để màn hình trắng — gợi ý + lịch sử.
  const recentSearches = useMemo(
    () => historyItems.filter((h) => h.type === "search").slice(0, 4),
    [historyItems],
  );
  const popular = useMemo(() => items.slice(0, 3), [items]);
  const showSuggest = debouncedQ.trim().length === 0 && !hasActiveFilters;
  // Gợi ý đầu trang đã hiện top-3 -> list bên dưới bắt đầu từ mục thứ 4
  // để không lặp lại đúng 3 card đó.
  const visibleItems = useMemo(
    () =>
      showSuggest ? items.filter((t) => !popular.some((p) => p.id === t.id)) : items,
    [items, popular, showSuggest],
  );

  const hasQueryFilter = Boolean(q.trim() || hasActiveFilters);
  let countText: string;
  if (isLoading && items.length === 0) {
    countText = queryText
      ? "Đang tìm WC quanh địa điểm..."
      : "Đang tìm WC sạch quanh bạn...";
  } else if (place) {
    countText =
      total > items.length
        ? `${items.length}/${total} WC quanh địa điểm`
        : `${items.length} WC quanh địa điểm`;
  } else if (q.trim() || hasActiveFilters) {
    countText =
      total > items.length
        ? `${items.length}/${total} kết quả`
        : `${items.length} kết quả`;
  } else {
    countText =
      total > items.length
        ? `${items.length}/${total} địa điểm gần bạn`
        : `${items.length} địa điểm gần bạn`;
  }

  const placeContent = place ? (
    <>
      <View style={styles.placeBarIcon}>
        <ArtIcon name="pin" size={18} />
      </View>
      <View style={styles.placeBarBody}>
        <Text style={styles.placeBarName} numberOfLines={1}>
          {place.name}
        </Text>
        {place.address ? (
          <Text style={styles.placeBarAddress} numberOfLines={1}>
            {place.address}
          </Text>
        ) : null}
      </View>
    </>
  ) : null;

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
        <Text style={styles.title}>
          {place ? "WC quanh địa điểm" : q.trim() ? "Kết quả tìm kiếm" : "Tìm kiếm"}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.search}>
        <ArtIcon name="search" size={22} />
        <TextInput
          style={styles.input}
          placeholder="Tìm WC sạch, địa danh, phường xã..."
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
        {q.length > 0 && (
          <TouchableOpacity
            onPress={() => setQ("")}
            hitSlop={10}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel="Xóa từ khóa"
          >
            <XMark size={12} color={colors.body} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.quickFilterScroll}
        contentContainerStyle={styles.quickFilters}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity
          onPress={() => setFilters({ free_only: !filters.free_only })}
          activeOpacity={0.8}
          hitSlop={6}
          style={[styles.qChip, filters.free_only && styles.qChipOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: !!filters.free_only }}
        >
          <Text style={[styles.qChipText, filters.free_only && styles.qChipTextOn]}>
            Miễn phí
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setFilters({ open_now: !filters.open_now })}
          activeOpacity={0.8}
          hitSlop={6}
          style={[styles.qChip, filters.open_now && styles.qChipOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: !!filters.open_now }}
        >
          <Text style={[styles.qChipText, filters.open_now && styles.qChipTextOn]}>
            Đang mở
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() =>
            setFilters({
              sort: filters.sort === "distance" ? "smart" : "distance",
            })
          }
          activeOpacity={0.8}
          hitSlop={6}
          style={[styles.qChip, filters.sort === "distance" && styles.qChipOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: filters.sort === "distance" }}
        >
          <Text
            style={[styles.qChipText, filters.sort === "distance" && styles.qChipTextOn]}
          >
            Gần nhất
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() =>
            setFilters({
              sort: filters.sort === "rating" ? "smart" : "rating",
            })
          }
          activeOpacity={0.8}
          hitSlop={6}
          style={[styles.qChip, filters.sort === "rating" && styles.qChipOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: filters.sort === "rating" }}
        >
          <Text
            style={[styles.qChipText, filters.sort === "rating" && styles.qChipTextOn]}
          >
            Đánh giá cao
          </Text>
        </TouchableOpacity>
        {hasActiveFilters && (
          <TouchableOpacity
            onPress={() => resetFilters(defaultRadius)}
            activeOpacity={0.8}
            hitSlop={6}
            style={[styles.qChip, styles.qChipClear]}
            accessibilityRole="button"
            accessibilityLabel="Xóa bộ lọc"
          >
            <Text style={styles.qChipClearText}>Xóa lọc</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {place ? (
        choices.length > 1 ? (
          <TouchableOpacity
            onPress={openPicker}
            activeOpacity={0.8}
            style={styles.placeBar}
            accessibilityRole="button"
            accessibilityLabel={`WC quanh ${place.name}${
              place.address ? `, ${place.address}` : ""
            }. ${choices.length} địa điểm trùng tên. Chạm để chọn địa điểm khác.`}
            accessibilityHint="Mở danh sách địa điểm cùng tên"
          >
            {placeContent}
            <View style={styles.placeBarAction}>
              <Text style={styles.placeBarActionText}>{choices.length} địa điểm</Text>
              <Chevron direction="down" size={10} color={colors.primaryDeep} />
            </View>
          </TouchableOpacity>
        ) : (
          <View
            style={styles.placeBar}
            accessible
            accessibilityRole="summary"
            accessibilityLabel={`WC quanh ${place.name}${
              place.address ? `, ${place.address}` : ""
            }. Khoảng cách tính từ địa điểm này.`}
          >
            {placeContent}
          </View>
        )
      ) : null}

      <View style={styles.countRow}>
        <Text style={styles.count}>{countText}</Text>
        {/* Đang tìm từ khoá mới nhưng vẫn hiện kết quả cũ (placeholder):
            hiện spinner nhỏ thay vì để user tưởng kết quả đã cập nhật. */}
        {isFetching &&
        !isLoading &&
        !isFetchingNextPage &&
        !pullRefreshing &&
        hasQueryFilter ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : null}
      </View>

      {(offline || !online) && !isLoading ? (
        <View style={styles.offlineNote}>
          <ArtIcon name="clock" size={16} />
          <Text style={styles.offlineNoteText}>
            {offline
              ? `${online ? "Dữ liệu đã lưu" : "Ngoại tuyến"} · tìm trong ${offlineTotalSaved} WC trên máy${
                  queryText ? " theo tên, địa chỉ, phường xã, địa danh" : ""
                }${
                  offlineCachedAt
                    ? ` · cập nhật ${timeAgo(new Date(offlineCachedAt).toISOString())}`
                    : ""
                }`
              : "Ngoại tuyến · chưa có dữ liệu đã lưu cho khu vực này"}
          </Text>
        </View>
      ) : null}

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : isError ? (
        <View style={styles.noResult}>
          <View style={styles.noResultEmoji}>
            <ArtIcon name="refresh" size={44} />
          </View>
          <Text style={styles.noResultTitle}>
            {!online || offline ? "Chưa có WC đã lưu phù hợp" : "Tải danh sách thất bại"}
          </Text>
          <Text style={styles.noResultDesc}>
            {!online || offline
              ? "Kết nối mạng để tìm kiếm, hoặc lưu khu vực khi có mạng để xem khi mất Internet."
              : "Kiểm tra mạng rồi thử lại nhé."}
          </Text>
          {!online || offline ? null : (
            <ArtButton
              art="searchRetry"
              onPress={() => refetch()}
              accessibilityLabel="Thử tải lại"
            />
          )}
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
                              h.title
                                .replace(/^Tìm kiếm "|"$|^Tìm theo địa chỉ "/g, "")
                                .replace(/"$/g, ""),
                            )
                          }
                        >
                          <Text style={styles.suggestChipText} numberOfLines={1}>
                            {h.title
                              .replace(/^Tìm kiếm "|"$|^Tìm theo địa chỉ "/g, "")
                              .replace(/"$/g, "")
                              .slice(0, 24)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
                <View style={styles.suggestGroup}>
                  <Text style={styles.suggestTitle}>Gợi ý cho bạn</Text>
                  <View style={styles.suggestChips}>
                    {[
                      "Công Viên Tao Đàn",
                      "Công viên",
                      "Trung tâm thương mại",
                      "Trạm xăng",
                      "Siêu thị",
                    ].map((s) => (
                      <TouchableOpacity
                        key={s}
                        style={[styles.suggestChip, styles.suggestChipHot]}
                        onPress={() => setQ(s)}
                        accessibilityRole="button"
                        accessibilityLabel={`Tìm WC quanh ${s}`}
                      >
                        <Text style={styles.suggestChipText}>{s}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                {popular.length > 0 && (
                  <View style={styles.suggestGroup}>
                    <Text style={styles.suggestTitle}>Gần bạn</Text>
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
              <ArtTile source={SEARCH_EMPTY_ART.source} size={120} radius={36} />
              <Text style={styles.noResultTitle}>
                {place
                  ? `Chưa có WC quanh “${place.name.slice(0, 30)}”`
                  : debouncedQ.trim()
                    ? `Không tìm thấy “${debouncedQ.trim().slice(0, 30)}”`
                    : hasActiveFilters
                      ? "Không có WC khớp bộ lọc"
                      : "Chưa có WC quanh đây"}
              </Text>
              <Text style={styles.noResultDesc}>
                {offline
                  ? debouncedQ.trim()
                    ? "Không có WC đã lưu khớp từ khóa. Kết nối mạng để tìm quanh địa danh hoặc trong toàn bộ dữ liệu."
                    : "Không có WC đã lưu khớp bộ lọc. Kết nối mạng để tìm thêm."
                  : place
                    ? hasActiveFilters
                      ? "Thử tắt bớt bộ lọc để xem thêm WC quanh địa điểm này."
                      : "Thử địa danh khác hoặc quay lại bản đồ để đổi bán kính tìm kiếm."
                    : debouncedQ.trim()
                      ? "Thử tên địa danh, phường xã hoặc từ khóa ngắn hơn; hoặc xóa bộ lọc đang bật."
                      : hasActiveFilters
                        ? "Thử tắt bớt bộ lọc để xem thêm WC gần bạn."
                        : "Kéo bản đồ sang khu vực khác hoặc thử tải lại nhé."}
              </Text>
              {debouncedQ.trim() ? (
                <ArtButton
                  art="searchClear"
                  onPress={() => setQ("")}
                  accessibilityLabel="Xóa tìm kiếm"
                />
              ) : hasActiveFilters ? (
                <ArtButton
                  art="filterClear"
                  onPress={() => resetFilters(defaultRadius)}
                  accessibilityLabel="Xóa bộ lọc"
                />
              ) : (
                <ArtButton
                  art="searchRetry"
                  onPress={() => refetch()}
                  accessibilityLabel="Thử tải lại"
                />
              )}
            </View>
          }
        />
      )}

      <PlacePickerSheet
        visible={pickerOpen}
        places={choices}
        selected={place}
        onSelect={handlePickPlace}
        onClose={closePicker}
      />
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
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontFamily: fonts.medium,
    color: colors.ink,
    paddingVertical: spacing.md,
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  quickFilterScroll: {
    flexGrow: 0,
    marginTop: spacing.sm,
  },
  quickFilters: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    alignItems: "center",
  },
  qChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: "center",
    alignItems: "center",
  },
  qChipOn: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  qChipText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  qChipTextOn: {
    color: colors.surface,
    fontFamily: fonts.bold,
  },
  qChipClear: {
    borderColor: colors.error,
    backgroundColor: colors.surface,
  },
  qChipClearText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.errorText,
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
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
  placeBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    minHeight: 58,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
  },
  placeBarIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  placeBarBody: { flex: 1, minWidth: 0, justifyContent: "center", gap: 2 },
  placeBarName: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  placeBarAddress: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  placeBarAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    flexShrink: 0,
  },
  placeBarActionText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  offlineNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.amberBg,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: 14,
  },
  offlineNoteText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.amber,
  },
  suggest: { gap: 16, paddingBottom: spacing.sm },
  suggestGroup: { gap: 8 },
  suggestTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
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
  suggestChipText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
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
  noResultTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  noResultDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  center: { marginTop: spacing.xl, alignItems: "center" },
});
