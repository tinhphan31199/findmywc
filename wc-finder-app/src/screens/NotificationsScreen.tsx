import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { NotiList } from "../components/Noti";
import { useNotifications } from "../stores/notifications";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  // Mọi thông báo (mock seed + toast live) đều đọc từ store trung tâm.
  const items = useNotifications((s) => s.items);
  const markRead = useNotifications((s) => s.markRead);
  const markAllRead = useNotifications((s) => s.markAllRead);
  const unread = items.reduce((n, i) => n + (i.unread ? 1 : 0), 0);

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
        <Text style={styles.title}>Thông báo</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Settings")}
          hitSlop={8}
          style={styles.gearBtn}
          accessibilityLabel="Mở cài đặt"
        >
          <Text style={styles.gear}>⚙</Text>
        </TouchableOpacity>
      </View>

      {/* Tổng quan tự tin: N chưa đọc + nút dọn dẹp một chạm. */}
      {unread > 0 ? (
        <View style={styles.summary}>
          <View style={styles.summaryDot} />
          <Text style={styles.summaryText}>
            {unread} thông báo mới ✨
          </Text>
          <TouchableOpacity
            onPress={markAllRead}
            activeOpacity={0.7}
            style={styles.readAll}
            accessibilityLabel="Đánh dấu tất cả đã đọc"
          >
            <Text style={styles.readAllText}>Đọc hết</Text>
          </TouchableOpacity>
        </View>
      ) : items.length > 0 ? (
        <View style={styles.summaryCalm}>
          <Text style={styles.summaryCalmText}>🎉 Mọi thứ đã đọc xong!</Text>
        </View>
      ) : null}
      <NotiList data={items} onPress={(n) => markRead(n.id)} />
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
  title: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  gearBtn: {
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
  gear: { fontSize: 20, lineHeight: 24, textAlign: "center" },
  // Dải tổng quan: mint khi có mới, chữ calm khi đã đọc hết (Peak-End).
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 4,
    backgroundColor: "#DFF6F4",
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.35)",
    borderRadius: 16,
    paddingHorizontal: 16,
    minHeight: 52,
  },
  summaryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    flexShrink: 0,
  },
  summaryText: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  summaryCalm: {
    marginHorizontal: 16,
    marginTop: 4,
    backgroundColor: "#F4FCFB",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    borderRadius: 16,
    paddingHorizontal: 16,
    minHeight: 48,
    justifyContent: "center",
  },
  summaryCalmText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.body,
    textAlign: "center",
  },
  readAll: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.35)",
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
  },
  readAllText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
});
