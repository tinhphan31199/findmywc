import { useEffect } from "react";
import {
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useHistory, type HistoryEntry } from "../stores/history";
import { colors, fonts, spacing } from "../theme";
import { timeAgo } from "../utils/format";

type Props = NativeStackScreenProps<RootStackParamList, "History">;

const TYPE_META: Record<HistoryEntry["type"], { glyph: string; label: string }> =
  {
    search: { glyph: "⌕", label: "Tìm kiếm" },
    filter: { glyph: "⧩", label: "Lọc" },
    favorite: { glyph: "♥︎", label: "Yêu thích" },
    unfavorite: { glyph: "♡︎", label: "Bỏ yêu thích" },
    review: { glyph: "★", label: "Đánh giá" },
    checkin: { glyph: "＋", label: "Check-in" },
  };

// Màn Lịch sử hoạt động: tìm kiếm / lọc / yêu thích / đánh giá / check-in.
export function HistoryScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const items = useHistory((s) => s.items);
  const load = useHistory((s) => s.load);
  const clear = useHistory((s) => s.clear);

  useEffect(() => {
    load();
  }, [load]);

  const confirmClear = () => {
    if (items.length === 0) return;
    Alert.alert("Xóa lịch sử", "Xóa toàn bộ lịch sử hoạt động?", [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: clear },
    ]);
  };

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
        <Text style={styles.title}>Lịch sử hoạt động</Text>
        <TouchableOpacity onPress={confirmClear} hitSlop={12}>
          <Text style={[styles.clear, items.length === 0 && styles.clearDisabled]}>
            Xóa
          </Text>
        </TouchableOpacity>
      </View>

      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyGlyph}>◷</Text>
          <Text style={styles.emptyText}>Chưa có hoạt động nào.</Text>
          <Text style={styles.emptySub}>
            Tìm kiếm, lọc, yêu thích, đánh giá và check-in sẽ hiện ở đây.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => it.id}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: spacing.xl + insets.bottom },
          ]}
          renderItem={({ item }) => {
            const meta = TYPE_META[item.type];
            const body = (
              <View style={styles.row}>
                <View style={styles.icon}>
                  <Text style={styles.iconGlyph}>{meta.glyph}</Text>
                </View>
                <View style={styles.info}>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.itemSub} numberOfLines={1}>
                    {meta.label}
                    {item.detail ? ` · ${item.detail}` : ""} ·{" "}
                    {timeAgo(new Date(item.createdAt).toISOString())}
                  </Text>
                </View>
                {item.toiletId ? <Text style={styles.chev}>›</Text> : null}
              </View>
            );
            return item.toiletId ? (
              <TouchableOpacity
                onPress={() =>
                  navigation.navigate("Detail", { id: item.toiletId! })
                }
                activeOpacity={0.7}
              >
                {body}
              </TouchableOpacity>
            ) : (
              body
            );
          }}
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
  back: { fontSize: 24, color: colors.ink, width: 40 },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    textAlign: "center",
  },
  clear: {
    fontSize: 13,
    color: colors.danger,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    width: 40,
    textAlign: "right",
  },
  clearDisabled: { color: colors.muted, opacity: 0.5 },
  list: { paddingHorizontal: 14, gap: 8, paddingTop: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  iconGlyph: { fontSize: 16, color: colors.primary },
  info: { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: {
    fontSize: 13,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  itemSub: { fontSize: 11, color: colors.muted, fontFamily: fonts.regular },
  chev: { fontSize: 16, color: colors.muted },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: spacing.xl },
  emptyGlyph: { fontSize: 44, color: colors.muted },
  emptyText: { fontSize: 14, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink },
  emptySub: { fontSize: 12, color: colors.muted, textAlign: "center", fontFamily: fonts.regular },
});
