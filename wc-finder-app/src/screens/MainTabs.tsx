import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { BottomNav } from "../components/BottomNav";
import type { RootStackParamList } from "../navigation/types";
import { useSession } from "../stores/session";
import { colors } from "../theme";
import { CheckinScreen } from "./CheckinScreen";
import { FavoritesScreen } from "./FavoritesScreen";
import { HomeScreen } from "./HomeScreen";
import { NotificationsScreen } from "./NotificationsScreen";
import { ProfileScreen } from "./ProfileScreen";

type Props = NativeStackScreenProps<RootStackParamList, "Main">;

// Tab host theo pen: Trang chủ / Yêu thích / Thông báo / Cá nhân.
export function MainTabs(_props: Props) {
  const activeTab = useSession((s) => s.activeTab);
  const setTab = useSession((s) => s.setTab);
  const [checkinOpen, setCheckinOpen] = useState(false);

  return (
    <View style={styles.root}>
      <View style={styles.body}>
        {activeTab === "home" && <HomeScreen />}
        {activeTab === "favorites" && <FavoritesScreen />}
        {activeTab === "notifications" && <NotificationsScreen />}
        {activeTab === "profile" && <ProfileScreen />}
      </View>
      <BottomNav active={activeTab} onChange={setTab} onCheckin={() => setCheckinOpen(true)} />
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
