import { useMemo, useState } from "react";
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
import { PlaceCard } from "../components/PlaceCard";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import type { RootStackParamList } from "../navigation/types";
import { useFavorites } from "../stores/favorites";
import { useHistory } from "../stores/history";
import { colors, fonts, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SearchScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const [q, setQ] = useState("");
  const { items: all, isLoading, isError, refetch } = useNearbyToilets();
  const toggleFav = useFavorites((s) => s.toggle);
  const hasFav = useFavorites((s) => s.has);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((t) => (t.name ?? "").toLowerCase().includes(needle));
  }, [all, q]);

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
          onSubmitEditing={() => {
            const keyword = q.trim();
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
          contentContainerStyle={[
            styles.list,
            { paddingBottom: spacing.xl + insets.bottom },
          ]}
          renderItem={({ item }) => (
            <PlaceCard
              toilet={item}
              onPress={() => navigation.navigate("Detail", { id: item.id })}
              isFavorite={hasFav(item.id)}
              onToggleFavorite={() => toggleFav(item)}
            />
          )}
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
