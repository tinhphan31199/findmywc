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
import { BackButton, Chevron, XMark } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { EmptyArtCard } from "../components/EmptyArtCard";
import type { ArtIconName } from "../assets/iconArtSource";
import { HISTORY_EMPTY_BG } from "../assets/emptyBgSource";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import {
  historySearchQuery,
  useHistory,
  type HistoryEntry,
} from "../stores/history";
import { useNotiDialog } from "../stores/dialog";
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

const TYPE_ICON: Record<string, ArtIconName> = {
  search: "search",
  filter: "filter",
  checkin: "plus",
  review: "star",
  favorite: "heart",
  unfavorite: "close",
};

function TypeIcon({ type }: { type: HistoryEntry["type"] }) {
  return <ArtIcon name={TYPE_ICON[type] ?? "clock"} size={32} />;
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
  // Search với từ khóa cũ; filter -> mở bản đồ để lọc lại khu vực.
  const rerun = (item: HistoryEntry) => {
    if (item.toiletId) {
      navigation.navigate("Detail", { id: item.toiletId });
      return;
    }
    if (item.type === "search") {
      const q = historySearchQuery(item);
      navigation.navigate("Search", q ? { q } : undefined);
      return;
    }
    if (item.type === "filter") {
      navigation.navigate("NearbyMap");
    }
  };
  const tappable = (item: HistoryEntry) =>
    !!item.toiletId || item.type === "search" || item.type === "filter";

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
        <TouchableOpacity
          onPress={confirmClear}
          hitSlop={12}
          disabled={items.length === 0}
          accessibilityRole="button"
          accessibilityLabel="Xóa toàn bộ lịch sử"
          accessibilityState={{ disabled: items.length === 0 }}
        >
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
        <EmptyArtCard
          source={HISTORY_EMPTY_BG.source}
          title="Chưa có hoạt động nào."
          desc="Tìm kiếm, lọc, yêu thích, đánh giá và check-in sẽ hiện ở đây."
          onPressCta={() => navigation.navigate("Search", undefined)}
          ctaLabel="Tìm kiếm WC"
          tip="Mẹo: chạm vào một hoạt động để mở lại tìm kiếm hoặc WC đó"
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => it.id}
          contentContainerStyle={[styles.list, { paddingBottom: spacing.xl }]}
          renderItem={({ item }) => {
            // Dữ liệu cũ có thể chứa type lạ (bản app trước) — đừng crash.
            const meta = TYPE_META[item.type] ?? { label: "Hoạt động" };
            const canOpen = tappable(item);
            const hint = item.toiletId
              ? "Mở chi tiết WC"
              : item.type === "search"
                ? "Tìm lại từ khóa này"
                : item.type === "filter"
                  ? "Mở bản đồ để lọc khu vực"
                  : undefined;
            const main = (
              <>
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
                {canOpen ? (
                  <Chevron direction="right" size={13} color={colors.primary} />
                ) : null}
              </>
            );
            return (
              <View style={styles.row}>
                {canOpen ? (
                  <TouchableOpacity
                    onPress={() => rerun(item)}
                    activeOpacity={0.7}
                    style={styles.rowMain}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}, ${meta.label}`}
                    accessibilityHint={hint}
                  >
                    {main}
                  </TouchableOpacity>
                ) : (
                  <View style={styles.rowMain}>{main}</View>
                )}
                <TouchableOpacity
                  onPress={() => removeOne(item.id)}
                  hitSlop={8}
                  style={styles.rowX}
                  accessibilityRole="button"
                  accessibilityLabel="Xóa dòng lịch sử này"
                >
                  <XMark size={12} color={colors.muted} />
                </TouchableOpacity>
              </View>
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
    color: colors.errorText,
    fontWeight: "700",
    fontFamily: fonts.bold,
    minWidth: 44,
    minHeight: 44,
    textAlign: "right",
    textAlignVertical: "center",
  },
  clearDisabled: { color: colors.muted, opacity: 0.5 },
  list: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingTop: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
    padding: spacing.md,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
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
});
