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
import { colors, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SearchScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const [q, setQ] = useState("");
  const { data, isLoading, isError, refetch } = useNearbyToilets();
  const toggleFav = useFavorites((s) => s.toggle);
  const hasFav = useFavorites((s) => s.has);

  const items = useMemo(() => {
    const all = data?.items ?? [];
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((t) => (t.name ?? "").toLowerCase().includes(needle));
  }, [data, q]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Kết quả tìm kiếm</Text>
        <View style={styles.back} />
      </View>

      <View style={styles.search}>
        <Text style={styles.searchGlyph}>🔍</Text>
        <TextInput
          style={styles.input}
          placeholder="Tìm kiếm nhà vệ sinh gần bạn"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
          autoFocus
        />
      </View>

      <Text style={styles.count}>
        {data ? `${items.length} địa điểm gần bạn` : "Đang tìm..."}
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
          contentContainerStyle={styles.list}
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
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  back: { fontSize: 28, color: colors.ink, width: 28 },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.ink },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.canvas,
    borderRadius: 12,
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  searchGlyph: { fontSize: 14 },
  input: { flex: 1, fontSize: 12, color: colors.ink, paddingVertical: spacing.md },
  count: {
    fontSize: 11,
    color: colors.muted,
    marginHorizontal: spacing.lg,
    marginVertical: spacing.sm,
  },
  list: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  center: { marginTop: spacing.xl, alignItems: "center" },
  error: { color: colors.danger },
  retry: { color: colors.primary, fontWeight: "700", marginTop: spacing.sm },
});
