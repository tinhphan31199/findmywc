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
        <View style={styles.side} />
        <Text style={styles.title}>Thông báo</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Settings")}
          hitSlop={12}
        >
          <Text style={styles.gear}>⚙</Text>
        </TouchableOpacity>
      </View>

      {/* Mọi thông báo đều render qua component Noti chung. */}
      {unread > 0 && (
        <TouchableOpacity
          onPress={markAllRead}
          activeOpacity={0.7}
          style={styles.readAll}
          accessibilityLabel="Đánh dấu tất cả đã đọc"
        >
          <Text style={styles.readAllText}>
            Đánh dấu đã đọc ({unread})
          </Text>
        </TouchableOpacity>
      )}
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
  side: { width: 18 },
  title: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  gear: { fontSize: 18, width: 18, textAlign: "center" },
  readAll: { alignSelf: "flex-end", paddingHorizontal: spacing.lg, paddingVertical: 12, minHeight: 44 },
  readAllText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
});
