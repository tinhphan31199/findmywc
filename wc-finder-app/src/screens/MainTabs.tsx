import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { BottomNav, type TabKey } from "../components/BottomNav";
import type { RootStackParamList } from "../navigation/types";
import { useSession } from "../stores/session";
import { requireLogin } from "../utils/requireAuth";
import { colors } from "../theme";
import { CheckinScreen } from "./CheckinScreen";
import { FavoritesScreen } from "./FavoritesScreen";
import { HomeScreen } from "./HomeScreen";
import { NotificationsScreen } from "./NotificationsScreen";
import { ProfileScreen } from "./ProfileScreen";

type Props = NativeStackScreenProps<RootStackParamList, "Main">;

// Tab host theo pen: Trang chủ / Yêu thích / Thông báo / Cá nhân.
export function MainTabs(_props: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const activeTab = useSession((s) => s.activeTab);
  const setTab = useSession((s) => s.setTab);
  const [checkinOpen, setCheckinOpen] = useState(false);

  // Check-in cần tài khoản: khách bấm -> modal bắt đăng nhập,
  // OK thì nhảy sang Login.
  const openCheckin = () => {
    if (!requireLogin(() => navigation.navigate("Login"), "check-in địa điểm"))
      return;
    setCheckinOpen(true);
  };

  // 2 tab Yêu thích / Thông báo cần tài khoản: khách bấm -> modal
  // bắt đăng nhập, OK thì nhảy sang Login, ở lại tab hiện tại.
  const changeTab = (tab: TabKey) => {
    if (tab === "favorites") {
      if (!requireLogin(() => navigation.navigate("Login"), "xem địa điểm yêu thích"))
        return;
    } else if (tab === "notifications") {
      if (!requireLogin(() => navigation.navigate("Login"), "xem thông báo"))
        return;
    }
    setTab(tab);
  };

  return (
    <View style={styles.root}>
      <View style={styles.body}>
        {activeTab === "home" && <HomeScreen />}
        {activeTab === "favorites" && <FavoritesScreen />}
        {activeTab === "notifications" && <NotificationsScreen />}
        {activeTab === "profile" && <ProfileScreen />}
      </View>
      <BottomNav active={activeTab} onChange={changeTab} onCheckin={openCheckin} />
      <Modal
        visible={checkinOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCheckinOpen(false)}
      >
        <CheckinScreen onClose={() => setCheckinOpen(false)} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1 },
});
