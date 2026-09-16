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

  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => <PlaceRow toilet={item} />,
    [],
  );

  const items = useMemo(() => {
    const needle = sanitizeText(debouncedQ, SEARCH_MAX).toLowerCase();
    if (!needle) return all;
    return all.filter((t) => (t.name ?? "").toLowerCase().includes(needle));
  }, [all, debouncedQ]);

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
          ? "Đang tìm..."
          : `${items.length} địa điểm gần bạn`}
      </Text>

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
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  back: {includeFontPadding: false, textAlignVertical: "center", fontSize: 22, lineHeight: 26, color: colors.ink, width: 18, textAlign: "center" },
  title: { flex: 1, fontSize: 18, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, textAlign: "center" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.canvas,
    borderRadius: 12,
    height: 40,
    marginHorizontal: 14,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchGlyph: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", fontSize: 16, lineHeight: 20, color: colors.muted, flexShrink: 0 },
  input: {includeFontPadding: false, textAlignVertical: "center", flex: 1, minWidth: 0, fontSize: 12, color: colors.ink, paddingVertical: spacing.md },
  count: {
    fontSize: 11,
    color: colors.muted,
    marginHorizontal: 14,
    marginVertical: spacing.sm,
  },
  list: { paddingHorizontal: 14, gap: 10, paddingBottom: spacing.xl },
  center: { marginTop: spacing.xl, alignItems: "center" },
  error: { color: colors.danger },
  retry: { color: colors.primary, fontWeight: "700", fontFamily: fonts.bold, marginTop: spacing.sm },
});
