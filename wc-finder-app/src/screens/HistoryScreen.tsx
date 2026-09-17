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
  back: { fontSize: 22, lineHeight: 28, color: colors.primaryDark, width: 44, height: 44, textAlign: "center", textAlignVertical: "center" },
  title: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  clear: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.danger,
    fontWeight: "700",
    fontFamily: fonts.bold,
    minWidth: 44,
    minHeight: 44,
    textAlign: "right",
    textAlignVertical: "center",
  },
  clearDisabled: { color: colors.muted, opacity: 0.5 },
  list: { paddingHorizontal: 16, gap: 12, paddingTop: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#D9ECEA",
    borderRadius: 20,
    padding: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  iconGlyph: { fontSize: 20, color: colors.primaryDark },
  info: { flex: 1, minWidth: 0, gap: 4 },
  itemTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  itemSub: { fontSize: 12, color: colors.body, fontFamily: fonts.regular },
  chev: { fontSize: 18, color: colors.primary },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: spacing.xl },
  emptyGlyph: { fontSize: 44, color: colors.primary },
  emptyText: { fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink },
  emptySub: { fontSize: 14, lineHeight: 20, color: colors.body, textAlign: "center", fontFamily: fonts.regular },
});
