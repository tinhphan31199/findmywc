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
import { NOTICES } from "../data/mock";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();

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

      <FlatList
        data={NOTICES}
        keyExtractor={(n) => n.id}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: spacing.xl + insets.bottom },
        ]}
        renderItem={({ item }) => (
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
              <Text style={[styles.msgTitle, !item.unread && styles.msgSeen]}>
                {item.title}
              </Text>
              <Text style={styles.msgBody}>{item.body}</Text>
              <Text style={styles.msgTime}>{item.time}</Text>
            </View>
          </View>
        )}
      />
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
  side: { width: 18 },
  title: { flex: 1, fontSize: 18, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, textAlign: "center" },
  gear: { fontSize: 18, width: 18, textAlign: "center" },
  list: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: spacing.xl },
  row: { flexDirection: "row", gap: 10, paddingVertical: 12, minWidth: 0 },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  iconUnread: { backgroundColor: colors.chip },
  iconRead: { backgroundColor: colors.canvas },
  iconGlyph: { fontSize: 16, color: colors.primary },
  msg: { flex: 1, minWidth: 0, flexShrink: 1, gap: 4 },
  msgTitle: { fontSize: 12, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink },
  msgSeen: { fontWeight: "600", fontFamily: fonts.semiBold },
  msgBody: { fontSize: 10, color: colors.muted },
  msgTime: { fontSize: 9, color: colors.primary },
});
