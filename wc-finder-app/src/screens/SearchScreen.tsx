import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { PlaceRow } from "../components/PlaceRow";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import type { RootStackParamList } from "../navigation/types";
import { useHistory } from "../stores/history";
import type { NearbyToilet } from "../types";
import { SEARCH_MAX, sanitizeText } from "../utils/validation";
import { colors, fonts, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SearchScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const [q, setQ] = useState("");
  // Specbuild: search debounce 300ms — gõ liên tục không lọc/render lại list.
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { items: all, isLoading, isError, refetch } = useNearbyToilets();
  const historyItems = useHistory((s) => s.items);

  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => <PlaceRow toilet={item} />,
    [],
  );

  const items = useMemo(() => {
    const needle = sanitizeText(debouncedQ, SEARCH_MAX).toLowerCase();
    if (!needle) return all;
    return all.filter((t) => (t.name ?? "").toLowerCase().includes(needle));
  }, [all, debouncedQ]);

  // Smarter search: không bao giờ để màn hình trắng — gợi ý + lịch sử.
  const recentSearches = useMemo(
    () =>
      historyItems
        .filter((h) => h.type === "search")
        .slice(0, 4),
    [historyItems],
  );
  const popular = useMemo(() => all.slice(0, 3), [all]);
  const showSuggest = debouncedQ.trim().length === 0;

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
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Kết quả tìm kiếm</Text>
        <View style={styles.back} />
      </View>

      <View style={styles.search}>
        <Text style={styles.searchGlyph}>⌕</Text>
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

      <Text style={styles.count}>
        {isLoading && all.length === 0
          ? "Đang tìm WC sạch quanh bạn..."
          : `${items.length} địa điểm gần bạn`}
      </Text>

      {showSuggest && !isLoading && !isError && (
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
                      ⌕ {h.title.replace(/^Tìm kiếm "|"$|^Tìm theo địa chỉ "/g, "").replace(/"$/g, "").slice(0, 24)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
          <View style={styles.suggestGroup}>
            <Text style={styles.suggestTitle}>Gợi ý cho bạn ✨</Text>
            <View style={styles.suggestChips}>
              {["Miễn phí", "Có vòi xịt", "Trung tâm thương mại", "Gần công viên"].map(
                (s) => (
                  <TouchableOpacity
                    key={s}
                    style={[styles.suggestChip, styles.suggestChipHot]}
                    onPress={() => setQ(s === "Miễn phí" ? "" : s)}
                  >
                    <Text style={styles.suggestChipText}>{s}</Text>
                  </TouchableOpacity>
                ),
              )}
            </View>
          </View>
          {popular.length > 0 && (
            <View style={styles.suggestGroup}>
              <Text style={styles.suggestTitle}>Được yêu thích gần đây 💧</Text>
            </View>
          )}
        </View>
      )}

      {isLoading ? (
        <ActivityIndicator color={colors.primary} style={styles.center} />
      ) : isError ? (
        <View style={styles.center}>
          <Text style={styles.error}>Tải danh sách thất bại.</Text>
          <TouchableOpacity onPress={() => refetch()}>
            <Text style={styles.retry}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.id}
          renderItem={renderPlaceRow}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          contentContainerStyle={[
            styles.list,
            { paddingBottom: spacing.xl + insets.bottom },
          ]}
          ListEmptyComponent={
            <View style={styles.noResult}>
              <Text style={styles.noResultEmoji}>🔍</Text>
              <Text style={styles.noResultTitle}>
                Không tìm thấy “{debouncedQ.trim().slice(0, 30)}”
              </Text>
              <Text style={styles.noResultDesc}>
                Thử từ khóa ngắn hơn, xóa bộ lọc, hoặc kéo bản đồ ra xa hơn.
              </Text>
              <TouchableOpacity
                style={styles.noResultBtn}
                onPress={() => setQ("")}
                activeOpacity={0.85}
              >
                <Text style={styles.noResultBtnText}>Xóa tìm kiếm</Text>
              </TouchableOpacity>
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
  back: {includeFontPadding: false, textAlignVertical: "center", fontSize: 22, lineHeight: 28, color: colors.primaryDark, width: 44, height: 44, textAlign: "center", backgroundColor: "#FFFFFF", borderRadius: 22, borderWidth: 1, borderColor: "#D9ECEA" },
  title: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    height: 52,
    marginHorizontal: 16,
    paddingHorizontal: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: "#D9ECEA",
    shadowColor: "#087F83",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  searchGlyph: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", fontSize: 18, lineHeight: 22, color: colors.primary, flexShrink: 0 },
  input: {includeFontPadding: false, textAlignVertical: "center", flex: 1, minWidth: 0, fontSize: 14, fontFamily: fonts.medium, color: colors.ink, paddingVertical: spacing.md },
  count: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.body,
    marginHorizontal: 16,
    marginVertical: spacing.sm,
  },
  suggest: { paddingHorizontal: 16, gap: 16, marginBottom: spacing.sm },
  suggestGroup: { gap: 8 },
  suggestTitle: { fontSize: 14, lineHeight: 20, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink },
  suggestChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  suggestChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: 220,
    minHeight: 44,
    justifyContent: "center",
  },
  suggestChipHot: { backgroundColor: "#DFF6F4", borderColor: "rgba(25,184,176,0.25)" },
  suggestChipText: { fontSize: 13, lineHeight: 18, fontFamily: fonts.semiBold, color: colors.primaryDark },
  list: { paddingHorizontal: 16, gap: 12, paddingBottom: spacing.xl },
  noResult: {
    alignItems: "center",
    gap: 12,
    padding: 24,
    marginTop: 24,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#D9ECEA",
  },
  noResultEmoji: { fontSize: 40 },
  noResultTitle: { fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  noResultDesc: { fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, color: colors.body, textAlign: "center" },
  noResultBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    marginTop: 4,
  },
  noResultBtnText: { color: "#FFFFFF", fontWeight: "700", fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  center: { marginTop: spacing.xl, alignItems: "center" },
  error: { color: colors.danger },
  retry: { color: colors.primary, fontWeight: "700", fontFamily: fonts.bold, marginTop: spacing.sm },
});
