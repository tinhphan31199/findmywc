import { useEffect } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackButton, Chevron, ClockGlyph, FunnelGlyph, PlusGlyph, SearchGlyph, XMark } from "../components/icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useHistory, type HistoryEntry } from "../stores/history";
import { useNotiDialog } from "../stores/dialog";
import { PillButton } from "../components/ui";
import { colors, fonts, spacing } from "../theme";
import { timeAgo } from "../utils/format";

type Props = NativeStackScreenProps<RootStackParamList, "History">;

const TYPE_META: Record<HistoryEntry["type"], { label: string }> = {
  search: { label: "Tìm kiếm" },
  filter: { label: "Lọc" },
  favorite: { label: "Yêu thích" },
  unfavorite: { label: "Bỏ yêu thích" },
  review: { label: "Đánh giá" },
  checkin: { label: "Check-in" },
};

// Icon chrome vẽ tay; ♥︎/♡︎/★ giữ dạng ký tự vì là biểu tượng
// đánh giá/yêu thích dùng xuyên suốt app (cùng font Inter hiển thị ổn định).
function TypeIcon({ type }: { type: HistoryEntry["type"] }) {
  switch (type) {
    case "search":
      return <SearchGlyph size={18} color={colors.primaryDark} />;
    case "filter":
      return <FunnelGlyph size={16} color={colors.primaryDark} />;
    case "checkin":
      return <PlusGlyph size={18} color={colors.primaryDark} />;
    default:
      return (
        <Text style={styles.iconGlyph}>
          {type === "review" ? "★" : type === "favorite" ? "♥︎" : "♡︎"}
        </Text>
      );
  }
}

// Màn Lịch sử hoạt động: tìm kiếm / lọc / yêu thích / đánh giá / check-in.
export function HistoryScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const items = useHistory((s) => s.items);
  const loaded = useHistory((s) => s.loaded);
  const load = useHistory((s) => s.load);
  const clear = useHistory((s) => s.clear);
  const removeOne = useHistory((s) => s.remove);

  useEffect(() => {
    load();
  }, [load]);

  // Tap entry để chạy lại: có toiletId -> mở Detail; search -> mở
  // Search với từ khóa cũ; loại khác giữ tĩnh.
  const rerun = (item: HistoryEntry) => {
    if (item.toiletId) {
      navigation.navigate("Detail", { id: item.toiletId });
      return;
    }
    if (item.type === "search") {
      const q = item.title
        .replace(/^Tìm kiếm "|"$|^Tìm theo địa chỉ "/g, "")
        .replace(/"$/g, "")
        .trim();
      navigation.navigate("Search", q ? { q } : undefined);
    }
  };
  const tappable = (item: HistoryEntry) =>
    !!item.toiletId || item.type === "search";

  const confirmClear = () => {
    if (items.length === 0) return;
    useNotiDialog.getState().show({
      title: "Xóa lịch sử",
      body: "Xóa toàn bộ lịch sử hoạt động?",
      actions: [
        { label: "Hủy", style: "cancel" },
        { label: "Xóa", style: "danger", onPress: clear },
      ],
    });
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
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>Lịch sử hoạt động</Text>
        <TouchableOpacity onPress={confirmClear} hitSlop={12}>
          <Text style={[styles.clear, items.length === 0 && styles.clearDisabled]}>
            Xóa
          </Text>
        </TouchableOpacity>
      </View>

      {!loaded ? (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.empty}>
          <ClockGlyph size={44} color={colors.primary} />
          <Text style={styles.emptyText}>Chưa có hoạt động nào.</Text>
          <Text style={styles.emptySub}>
            Tìm kiếm, lọc, yêu thích, đánh giá và check-in sẽ hiện ở đây.
          </Text>
          <PillButton
            title="Khám phá ngay →"
            variant="secondary"
            size="sm"
            onPress={() => navigation.navigate("Search", undefined)}
          />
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
            // Dữ liệu cũ có thể chứa type lạ (bản app trước) — đừng crash.
            const meta = TYPE_META[item.type] ?? { label: "Hoạt động" };
            const body = (
              <View style={styles.row}>
                <View style={styles.icon}>
                  <TypeIcon type={item.type} />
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
                {tappable(item) ? (
                  <Chevron direction="right" size={13} color={colors.primary} />
                ) : null}
                <TouchableOpacity
                  onPress={() => removeOne(item.id)}
                  hitSlop={8}
                  style={styles.rowX}
                  accessibilityLabel="Xóa dòng lịch sử này"
                >
                  <XMark size={12} color={colors.muted} />
                </TouchableOpacity>
              </View>
            );
            return tappable(item) ? (
              <TouchableOpacity
                onPress={() => rerun(item)}
                activeOpacity={0.7}
                accessibilityRole="button"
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
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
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
  list: { paddingHorizontal: spacing.lg, gap: 12, paddingTop: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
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
  rowX: {
    width: 44,
    height: 44,
    marginVertical: -8,
    marginRight: -8,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: spacing.xl },
  emptyText: { fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink },
  emptySub: { fontSize: 14, lineHeight: 20, color: colors.body, textAlign: "center", fontFamily: fonts.regular },
});
