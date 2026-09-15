import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useFavorites } from "../stores/favorites";
import { useSession } from "../stores/session";
import { colors, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const name = useSession((s) => s.name);
  const email = useSession((s) => s.email);
  const signOut = useSession((s) => s.signOut);
  const setTab = useSession((s) => s.setTab);
  const favCount = useFavorites((s) => s.items.length);

  const soon = (label: string) =>
    Alert.alert(label, "Tính năng sắp ra mắt.");

  const logout = () => {
    Alert.alert("Đăng xuất", "Bạn có chắc muốn đăng xuất?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Đăng xuất",
        style: "destructive",
        onPress: () => {
          signOut();
          navigation.replace("Login");
        },
      },
    ]);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <View style={styles.side} />
        <Text style={styles.title}>Cá nhân</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Settings")}
          hitSlop={12}
        >
          <Text style={styles.gear}>⚙</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.identity}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
        </View>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.email}>{email}</Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>12</Text>
            <Text style={styles.statLabel}>Đánh giá</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>8</Text>
            <Text style={styles.statLabel}>Đóng góp</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{favCount}</Text>
            <Text style={styles.statLabel}>Yêu thích</Text>
          </View>
        </View>
      </View>

      <View style={styles.menu}>
        <MenuItem label="Lịch sử hoạt động" onPress={() => soon("Lịch sử hoạt động")} />
        <MenuItem
          label="Địa điểm đã đóng góp"
          onPress={() => navigation.navigate("Search")}
        />
        <MenuItem
          label="Yêu thích của tôi"
          onPress={() => setTab("favorites")}
        />
        <MenuItem label="Trợ giúp & hỗ trợ" onPress={() => soon("Trợ giúp & hỗ trợ")} />
        <MenuItem label="Đăng xuất" danger onPress={logout} />
      </View>
    </View>
  );
}

function MenuItem({
  label,
  danger,
  onPress,
}: {
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={styles.item}>
      <Text style={[styles.itemLabel, danger && styles.itemDanger]}>
        {label}
      </Text>
      <Text style={styles.chev}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  side: { width: 28 },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.ink },
  gear: { fontSize: 18 },
  identity: { alignItems: "center", gap: 4, marginBottom: spacing.lg },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
  avatarText: { fontSize: 28, fontWeight: "800", color: colors.primary },
  name: { fontSize: 18, fontWeight: "800", color: colors.ink },
  email: { fontSize: 11, color: colors.muted },
  stats: { flexDirection: "row", marginTop: spacing.sm, gap: spacing.xl },
  stat: { alignItems: "center" },
  statValue: { fontSize: 18, fontWeight: "800", color: colors.primary },
  statLabel: { fontSize: 10, color: colors.muted },
  menu: { paddingHorizontal: spacing.lg, gap: 2 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  itemLabel: { flex: 1, fontSize: 12, color: colors.ink },
  itemDanger: { color: colors.danger },
  chev: { fontSize: 18, color: colors.muted },
});
