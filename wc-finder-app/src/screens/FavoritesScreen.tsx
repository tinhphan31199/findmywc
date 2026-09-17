import { useCallback, useEffect } from "react";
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
import { PlaceRow } from "../components/PlaceRow";
import type { RootStackParamList } from "../navigation/types";
import { useFavorites } from "../stores/favorites";
import { useSession } from "../stores/session";
import type { NearbyToilet } from "../types";
import { colors, fonts, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function FavoritesScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const items = useFavorites((s) => s.items);
  const load = useFavorites((s) => s.load);
  const setTab = useSession((s) => s.setTab);

  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => <PlaceRow toilet={item} />,
    [],
  );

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
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  back: { width: 18 },
  title: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  searchGlyph: { fontSize: 18, width: 44, height: 44, lineHeight: 42, textAlign: "center", color: colors.primaryDark, backgroundColor: "#FFFFFF", borderRadius: 22, borderWidth: 1, borderColor: "#D9ECEA", overflow: "hidden" },
  list: { paddingHorizontal: 16, gap: 12, paddingBottom: spacing.xl },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 34,
    paddingBottom: spacing.xl,
    gap: 16,
    minWidth: 0,
  },
  illustration: {
    width: 128,
    height: 128,
    borderRadius: 44,
    backgroundColor: "#DFF6F4",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  illustrationGlyph: { fontSize: 56, color: colors.primary },
  emptyTitle: { fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  emptyDesc: { fontSize: 14, lineHeight: 20, color: colors.body, textAlign: "center", fontFamily: fonts.regular },
  button: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "stretch",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  buttonText: { color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
});
