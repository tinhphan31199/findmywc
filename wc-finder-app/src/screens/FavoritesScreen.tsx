import { useEffect } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { PlaceCard } from "../components/PlaceCard";
import type { RootStackParamList } from "../navigation/types";
import { useFavorites } from "../stores/favorites";
import { useSession } from "../stores/session";
import { colors, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function FavoritesScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const items = useFavorites((s) => s.items);
  const load = useFavorites((s) => s.load);
  const toggleFav = useFavorites((s) => s.toggle);
  const hasFav = useFavorites((s) => s.has);
  const setTab = useSession((s) => s.setTab);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <View style={styles.back} />
        <Text style={styles.title}>Yêu thích</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Search")}
          hitSlop={12}
        >
          <Text style={styles.searchGlyph}>🔍</Text>
        </TouchableOpacity>
      </View>

      {items.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.illustration}>
            <Text style={styles.illustrationGlyph}>♡</Text>
          </View>
          <Text style={styles.emptyTitle}>Chưa có địa điểm yêu thích</Text>
          <Text style={styles.emptyDesc}>
            Lưu những nhà vệ sinh tiện lợi để tìm lại nhanh hơn.
          </Text>
          <TouchableOpacity
            onPress={() => setTab("home")}
            activeOpacity={0.85}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Khám phá ngay</Text>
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
  back: { width: 28 },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.ink },
  searchGlyph: { fontSize: 18 },
  list: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  illustration: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  illustrationGlyph: { fontSize: 40, color: colors.primary },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: colors.ink },
  emptyDesc: { fontSize: 12, color: colors.muted, textAlign: "center" },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.sm,
  },
  buttonText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
});
