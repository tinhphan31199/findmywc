import { memo } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { CARD_BG_ART } from "../assets/cardBgSource";
import type { Notice } from "../data/mock";
import { colors, fonts, outline, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";
import { CardBg } from "./CardBg";
import { Chevron } from "./icons";

// Component chung cho mọi thông báo trong app:
// - <Noti />: thẻ thông báo (tile icon + tiêu đề + nội dung + thời gian).
// - <NotiList />: danh sách tất cả + empty state có minh họa.

// Thời gian tương đối cho item lưu máy; mock cũ vẫn dùng chuỗi time sẵn có.
function noticeTime(n: Notice): string {
  if (!n.createdAt) return n.time;
  const minutes = Math.floor((Date.now() - n.createdAt) / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return `${Math.floor(hours / 24)} ngày trước`;
}

export const Noti = memo(function Noti({
  item,
  onPress,
}: {
  item: Notice;
  onPress?: (item: Notice) => void;
}) {
  const body = (
    <View style={[styles.card, item.unread && styles.cardUnread]}>
      <CardBg
        source={CARD_BG_ART[item.kind === "pin" ? "NOTI_PIN" : "NOTI_BELL"].source}
        dim={!item.unread}
      />
      <View
        style={[
          styles.icon,
          item.unread ? styles.iconUnread : styles.iconRead,
        ]}
      >
        {item.kind === "pin" ? (
          <ArtIcon name="home" size={36} />
        ) : (
          <ArtIcon name="bell" size={36} />
        )}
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
        <View style={styles.timeRow}>
          <Text style={styles.msgTime} numberOfLines={1}>
            {noticeTime(item)}
          </Text>
          {item.unread ? (
            <View style={styles.unreadPill}>
              <Text style={styles.unreadPillText}>Chưa đọc</Text>
            </View>
          ) : null}
        </View>
      </View>
      {/* Gợi ý chạm được: deep-link Detail hoặc đánh dấu đã đọc. */}
      {item.toiletId && onPress && (
        <View style={styles.go}>
          <Chevron direction="right" size={13} color={colors.primaryDark} />
        </View>
      )}
      {!item.toiletId && onPress && item.unread && (
        <View style={styles.markRead} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ArtIcon name="check" size={14} />
        </View>
      )}
    </View>
  );

  if (!onPress) return body;
  return (
    <TouchableOpacity
      onPress={() => onPress(item)}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${item.unread ? ", chưa đọc" : ""}`}
      accessibilityHint={item.toiletId ? "Mở chi tiết WC" : "Đánh dấu thông báo đã đọc"}
      accessibilityState={{ selected: !!item.unread }}
    >
      {body}
    </TouchableOpacity>
  );
});

export function NotiList({
  data,
  onPress,
  navClear = 0,
  emptyText = "Chưa có thông báo nào.",
}: {
  data: Notice[];
  onPress?: (item: Notice) => void;
  navClear?: number;
  emptyText?: string;
}) {
  return (
    <FlatList
      data={data}
      keyExtractor={(n) => n.id}
      contentContainerStyle={[styles.list, { paddingBottom: spacing.xl + navClear }]}
      ListEmptyComponent={
        <View style={styles.empty}>
          <View style={styles.emptyTile}>
            <ArtIcon name="bell" size={68} />
          </View>
          <Text style={styles.emptyTitle}>{emptyText}</Text>
          <Text style={styles.emptyDesc}>
            WC mới, đánh giá và cập nhật sẽ hiện ở đây. Quay lại sau nhé!
          </Text>
        </View>
      }
      renderItem={({ item }) => <Noti item={item} onPress={onPress} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  // Thẻ trắng bo 20; chưa đọc viền aqua + bóng, đã đọc phẳng hơn.
  card: {
    flexDirection: "row",
    gap: 12,
    padding: 12,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
  },
  cardUnread: {
    borderColor: outline.aqua40,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  iconUnread: { backgroundColor: colors.accentSoft },
  iconRead: { backgroundColor: colors.canvas },
  msg: { flex: 1, minWidth: 0, flexShrink: 1, gap: 4, justifyContent: "center" },
  go: { justifyContent: "center", flexShrink: 0, paddingLeft: 4 },
  markRead: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    flexShrink: 0,
  },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  unreadPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
  },
  unreadPillText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 10,
    lineHeight: 14,
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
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
    fontSize: 14,
    lineHeight: 20,
    color: colors.body,
    fontFamily: fonts.regular,
  },
  msgTime: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryDark,
    fontFamily: fonts.semiBold,
  },
  empty: {
    padding: spacing.xl,
    alignItems: "center",
    gap: 12,
  },
  emptyTile: {
    width: 104,
    height: 104,
    borderRadius: 36,
    backgroundColor: colors.accentSoft,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  emptyTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  emptyDesc: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
