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
import { colors, fonts, spacing } from "../theme";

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
        <View style={styles.back} />
        <Text style={styles.title}>Yêu thích</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Search")}
          hitSlop={12}
        >
          <Text style={styles.searchGlyph}>⌕</Text>
        </TouchableOpacity>
      </View>

      {items.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.illustration}>
            <Text style={styles.illustrationGlyph}>♡︎</Text>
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
  back: { width: 18 },
  title: { flex: 1, fontSize: 18, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, textAlign: "center" },
  searchGlyph: { fontSize: 18, width: 18, textAlign: "center", color: colors.ink },
  list: { paddingHorizontal: 14, gap: 10, paddingBottom: spacing.xl },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 34,
    paddingBottom: spacing.xl,
    gap: 14,
    minWidth: 0,
  },
  illustration: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  illustrationGlyph: { fontSize: 56, color: colors.primary },
  emptyTitle: { fontSize: 18, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink },
  emptyDesc: { fontSize: 12, color: colors.muted, textAlign: "center" },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 42,
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "stretch",
  },
  buttonText: { color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 13 },
});
