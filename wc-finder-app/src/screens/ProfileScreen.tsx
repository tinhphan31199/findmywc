import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import type { RootStackParamList } from "../navigation/types";
import { userApi } from "../services/user";
import { useFavorites } from "../stores/favorites";
import { useSession } from "../stores/session";
import { colors, fonts, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const name = useSession((s) => s.name);
  const email = useSession((s) => s.email);
  const signOut = useSession((s) => s.signOut);
  const favCount = useFavorites((s) => s.items.length);
  const userId = useSession((s) => s.userId);
  // Số liệu thật từ API theo đúng tài khoản đang login.
  const stats = useQuery({
    queryKey: ["me-stats", userId],
    queryFn: () => userApi.stats(),
    staleTime: 60_000,
  });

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
        <Text style={styles.title}>Cá nhân</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Settings")}
          hitSlop={12}
        >
          <Text style={styles.gear}>⚙</Text>
        </TouchableOpacity>
      </View>

      {/* Pen Profile content: avatar / identity / stats / menu-items, pad18 gap18. */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: spacing.xl + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {(name || email || "?").charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.name}>{name || "Khách"}</Text>
          {email ? <Text style={styles.email}>{email}</Text> : null}
        </View>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>
              {stats.isPending ? "–" : String(stats.data?.reviews ?? 0)}
            </Text>
            <Text style={styles.statLabel}>Đánh giá</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>
              {stats.isPending ? "–" : String(stats.data?.contributions ?? 0)}
            </Text>
            <Text style={styles.statLabel}>Đóng góp</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{favCount}</Text>
            <Text style={styles.statLabel}>Yêu thích</Text>
          </View>
        </View>
        <View style={styles.menu}>
          <MenuItem
            label="Lịch sử hoạt động"
            onPress={() => navigation.navigate("History")}
          />
          <MenuItem
            label="Địa điểm đã đóng góp"
            onPress={() => navigation.navigate("Search")}
          />
          <MenuItem
            label="Trợ giúp & hỗ trợ"
            onPress={() => navigation.navigate("Help")}
          />
          <MenuItem label="Đăng xuất" danger onPress={logout} />
        </View>
      </ScrollView>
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
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  side: { width: 18 },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    textAlign: "center",
  },
  gear: { fontSize: 18, width: 18, textAlign: "center" },
  // Pen: content pad18 gap18; avatar centered; stats packed left; items h39 no divider.
  scroll: { flex: 1, minWidth: 0 },
  content: {
    paddingHorizontal: 18,
    paddingTop: 18,
    gap: 18,
    alignItems: "center",
    flexGrow: 1,
    minWidth: 0,
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 28,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primary,
  },
  who: { gap: 4, alignItems: "center", minWidth: 0, alignSelf: "stretch" },
  name: {
    fontSize: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    textAlign: "center",
    flexShrink: 1,
  },
  email: {
    fontSize: 11,
    color: colors.muted,
    textAlign: "center",
    flexShrink: 1,
  },
  stats: {
    flexDirection: "row",
    alignSelf: "stretch",
    justifyContent: "space-around",
    minWidth: 0,
  },
  stat: { alignItems: "center", gap: 4, flex: 1, minWidth: 0 },
  statValue: {
    fontSize: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  statLabel: { fontSize: 10, color: colors.muted },
  menu: { gap: 18, alignSelf: "stretch" },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    minWidth: 0,
    gap: 8,
  },
  itemLabel: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    fontSize: 12,
    color: colors.ink,
  },
  itemDanger: { color: colors.danger },
  chev: { fontSize: 14, color: colors.muted, width: 14, textAlign: "center" },
});
