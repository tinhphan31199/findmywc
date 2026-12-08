import { useCallback, useEffect } from "react";
import {
  ActivityIndicator,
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
import { SearchGlyph, ToiletGlyph } from "../components/icons";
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
  const loaded = useFavorites((s) => s.loaded);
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
        <View style={{ width: 44 }} />
        <View style={styles.titleRow}>
          <Text style={styles.title}>Yêu thích</Text>
          {items.length > 0 ? (
            <View style={styles.countBubble}>
              <Text style={styles.countText}>{items.length}</Text>
            </View>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={() => navigation.navigate("Search")}
          hitSlop={8}
          style={styles.searchBtn}
          accessibilityLabel="Tìm kiếm"
        >
          <SearchGlyph size={20} />
        </TouchableOpacity>
      </View>

      {!loaded ? (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.illustration}>
            <ToiletGlyph size={64} />
            <View style={styles.heartBadge}>
              <Text style={styles.heartBadgeText}>♥</Text>
            </View>
          </View>
          <Text style={styles.emptyTitle}>Chưa có WC ruột nào 💗</Text>
          <Text style={styles.emptyDesc}>
            Lưu những WC sạch, tiện để tìm lại trong tích tắc.
          </Text>
          <TouchableOpacity
            onPress={() => setTab("home")}
            activeOpacity={0.85}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Khám phá ngay 🗺️</Text>
          </TouchableOpacity>
          <Text style={styles.tip}>
            Mẹo: chạm ♡ ở bất kỳ WC nào để lưu vào đây
          </Text>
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
  title: { fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center", flexShrink: 1 },
  titleRow: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minWidth: 0 },
  countBubble: {
    backgroundColor: "#FFD9E6",
    borderWidth: 1,
    borderColor: "rgba(255,158,187,0.5)",
    borderRadius: 999,
    minWidth: 28,
    height: 28,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: "#C2437A",
  },
  searchBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    shadowColor: "#087F83",
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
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
    width: 132,
    height: 132,
    borderRadius: 46,
    backgroundColor: "#FFD9E6",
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
  // Huy hiệu tim chồng lên góc tile: yêu thích².
  heartBadge: {
    position: "absolute",
    right: -6,
    bottom: -6,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FF7A9E",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#C2437A",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  heartBadgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: "#FFFFFF",
    fontSize: 18,
    lineHeight: 22,
  },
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
  buttonText: { color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  tip: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.body,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
