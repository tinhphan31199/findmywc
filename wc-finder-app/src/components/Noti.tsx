import { memo } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { Notice } from "../data/mock";
import { colors, fonts, spacing } from "../theme";

// Component chung cho mọi thông báo trong app:
// - <Noti />: 1 dòng thông báo (icon + tiêu đề + nội dung + thời gian).
// - <NotiList />: danh sách tất cả thông báo + trạng thái rỗng.
export const Noti = memo(function Noti({
  item,
  onPress,
}: {
  item: Notice;
  onPress?: (item: Notice) => void;
}) {
  const body = (
    <View style={styles.row}>
      <View
        style={[
          styles.icon,
          item.unread ? styles.iconUnread : styles.iconRead,
        ]}
      >
        <Text style={styles.iconGlyph}>
          {item.kind === "pin" ? "◎" : "○"}
        </Text>
      </View>
      <View style={styles.msg}>
        <View style={styles.titleRow}>
          <Text
            style={[styles.msgTitle, !item.unread && styles.msgSeen]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {item.title}
          </Text>
          {item.unread && <View style={styles.dot} />}
        </View>
        <Text
          style={styles.msgBody}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {item.body}
        </Text>
        <Text style={styles.msgTime} numberOfLines={1}>
          {item.time}
        </Text>
      </View>
    </View>
  );

  if (!onPress) return body;
  return (
    <TouchableOpacity onPress={() => onPress(item)} activeOpacity={0.7}>
      {body}
    </TouchableOpacity>
  );
});

export function NotiList({
  data,
  onPress,
  emptyText = "Chưa có thông báo nào.",
}: {
  data: Notice[];
  onPress?: (item: Notice) => void;
  emptyText?: string;
}) {
  return (
    <FlatList
      data={data}
      keyExtractor={(n) => n.id}
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{emptyText}</Text>
        </View>
      }
      renderItem={({ item }) => <Noti item={item} onPress={onPress} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: spacing.xl },
  row: { flexDirection: "row", gap: 12, paddingVertical: 12, minWidth: 0, minHeight: 48, alignItems: "center" },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  iconUnread: { backgroundColor: colors.chip },
  iconRead: { backgroundColor: colors.canvas },
  iconGlyph: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 20,
    lineHeight: 24,
    color: colors.primaryDark,
  },
  msg: { flex: 1, minWidth: 0, flexShrink: 1, gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  msgTitle: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  msgSeen: { fontWeight: "600", fontFamily: fonts.semiBold },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    flexShrink: 0,
  },
  msgBody: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    color: colors.body,
  },
  msgTime: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryDark,
  },
  empty: { padding: spacing.xl, alignItems: "center" },
  emptyText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
});
