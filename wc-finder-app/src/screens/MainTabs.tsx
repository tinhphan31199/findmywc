import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Animated, BackHandler, StyleSheet, View } from "react-native";
import { useFocusEffect, useIsFocused, useNavigation } from "@react-navigation/native";
import { Screen, ScreenContainer } from "react-native-screens";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { BottomNav, type TabKey } from "../components/BottomNav";
import { ExitConfirmModal } from "../components/ExitConfirmModal";
import type { RootStackParamList } from "../navigation/types";
import { useSession } from "../stores/session";
import { useMapStore } from "../stores/mapStore";
import { useNotifications } from "../stores/notifications";
import { userApi } from "../services/user";
import { requireLogin } from "../utils/requireAuth";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { closeTopSheetOnBack } from "../hooks/useSheetBack";
import { colors, motion } from "../theme";
import { FavoritesScreen } from "./FavoritesScreen";
import { HomeScreen } from "./HomeScreen";
import { NotificationsScreen } from "./NotificationsScreen";
import { ProfileScreen } from "./ProfileScreen";

type Props = NativeStackScreenProps<RootStackParamList, "Main">;

const TAB_ORDER: TabKey[] = ["home", "favorites", "notifications", "profile"];

const TabScreen = memo(function TabScreen({ tab }: { tab: TabKey }) {
  switch (tab) {
    case "favorites":
      return <FavoritesScreen />;
    case "notifications":
      return <NotificationsScreen />;
    case "profile":
      return <ProfileScreen />;
    case "home":
    default:
      return <HomeScreen />;
  }
});

// Tab host theo pen: Trang chủ / Yêu thích / Thông báo / Cá nhân.
// Các tab giữ mounted sau lần mở đầu (map Home không re-init khi quay lại),
// chuyển tab bằng crossfade ngắn thay vì "snap".
export function MainTabs(_props: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();
  const activeTab = useSession((s) => s.activeTab);
  const setTab = useSession((s) => s.setTab);
  const signedIn = useSession((s) => s.signedIn);
  const userId = useSession((s) => s.userId);

  // Nạp hộp thư đã lưu máy + prefetch stats ngay khi vào app để tab
  // Cá nhân không còn chờ cold-start BE (trước đây hiện "–" 15-20s).
  useEffect(() => {
    useNotifications.getState().load();
  }, []);
  useQuery({
    queryKey: ["me-stats", userId],
    queryFn: () => userApi.stats(),
    staleTime: 60_000,
    enabled: signedIn,
  });

  // Feed thật "WC mới quanh bạn": kéo nearby một lần mỗi phiên khi có tâm
  // bản đồ; toilet mới so với lần trước -> thông báo + badge tab.
  const feedSynced = useRef(false);
  useEffect(() => {
    if (!signedIn || feedSynced.current) return;
    const sync = () => {
      if (feedSynced.current) return;
      const { userLocation, center } = useMapStore.getState();
      const c = userLocation ?? center;
      if (!c) return;
      feedSynced.current = true;
      void useNotifications.getState().syncNearbyToilets(c);
    };
    sync();
    if (feedSynced.current) return;
    const unsubscribe = useMapStore.subscribe(() => {
      sync();
      if (feedSynced.current) unsubscribe();
    });
    return unsubscribe;
  }, [signedIn]);

  const reducedMotion = useReducedMotion();
  const fade = useRef(new Animated.Value(1)).current;
  const prevTab = useRef<TabKey>(activeTab);
  // Tab cũ giữ hiển thị bên dưới trong lúc crossfade (180ms) rồi ẩn hẳn.
  const [leavingTab, setLeavingTab] = useState<TabKey | null>(null);
  // Tab chỉ mount từ lần đầu được mở; sau đó giữ nguyên (giữ state/map).
  // Lần mount đầu KHÔNG fade: màn mới còn dựng UI, animate từ 0 dễ bị
  // "trống" nếu JS thread bận.
  const visited = useRef<Partial<Record<TabKey, boolean>>>({ home: true });
  const fadeOnSwitch = useRef(false);
  if (!visited.current[activeTab]) {
    visited.current[activeTab] = true;
    fadeOnSwitch.current = false;
  } else if (prevTab.current !== activeTab) {
    fadeOnSwitch.current = true;
  }

  useEffect(() => {
    if (prevTab.current === activeTab) return;
    const oldTab = prevTab.current;
    prevTab.current = activeTab;
    fade.stopAnimation();
    // Fade từ 0.4 (không từ 0): tab mới nhìn thấy ngay cả khi animation
    // phải chờ JS thread rảnh.
    if (reducedMotion || !fadeOnSwitch.current) {
      setLeavingTab(null);
      fade.setValue(1);
      return;
    }
    setLeavingTab(oldTab);
    fade.setValue(0.4);
    Animated.timing(fade, {
      toValue: 1,
      duration: motion.tab,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setLeavingTab(null);
    });
  }, [activeTab, reducedMotion, fade]);

  // Back tại màn chính (thao tác sẽ thoát app): chặn lại và mở dialog xác
  // nhận kèm logo động. Chỉ gắn khi Main đang focus — các màn đẩy lên trên
  // (Chi tiết, Cài đặt...) vẫn back theo stack bình thường.
  const [askExit, setAskExit] = useState(false);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        // Tab phụ (Yêu thích / Thông báo / Cá nhân): Back đưa về Trang chủ
        // thay vì hỏi thoát app.
        if (activeTab !== "home") {
          setTab("home");
          return true;
        }
        // Sheet đang mở trên tab Trang chủ (danh sách / tìm địa chỉ / điểm
        // đi / bộ lọc): Back đóng sheet trên cùng trước, chưa có sheet nào
        // mới hỏi thoát app.
        if (closeTopSheetOnBack()) return true;
        setAskExit(true);
        return true;
      });
      return () => {
        sub.remove();
        setAskExit(false);
      };
    }, [activeTab, setTab]),
  );

  // Check-in cần tài khoản: khách bấm -> modal bắt đăng nhập,
  // OK thì mở màn check-in trong stack.
  const openCheckin = useCallback(() => {
    if (
      !requireLogin(
        () => navigation.navigate("Login"),
        "check-in địa điểm",
        () => navigation.navigate("Checkin"),
      )
    )
      return;
    navigation.navigate("Checkin");
  }, [navigation]);

  // 2 tab Yêu thích / Thông báo cần tài khoản: khách bấm -> modal
  // bắt đăng nhập, OK thì nhảy sang Login, ở lại tab hiện tại.
  const changeTab = useCallback((tab: TabKey) => {
    if (tab === "favorites") {
      if (
        !requireLogin(
          () => navigation.navigate("Login"),
          "xem địa điểm yêu thích",
          () => setTab("favorites"),
        )
      )
        return;
    } else if (tab === "notifications") {
      if (
        !requireLogin(
          () => navigation.navigate("Login"),
          "xem thông báo",
          () => setTab("notifications"),
        )
      )
        return;
    }
    setTab(tab);
  }, [navigation, setTab]);

  return (
    <View style={styles.root}>
      <ScreenContainer style={styles.body}>
        {TAB_ORDER.map((tab) => {
          if (!visited.current[tab]) return null;
          const active = tab === activeTab;
          const shown = active || tab === leavingTab;
          return (
            <Screen
              key={tab}
              activityState={active ? 2 : shown ? 1 : 0}
              freezeOnBlur
              shouldFreeze={!shown || !focused}
              pointerEvents={active ? "auto" : "none"}
              accessibilityElementsHidden={!active}
              importantForAccessibility={active ? "auto" : "no-hide-descendants"}
              style={styles.layer}
            >
              <Animated.View
                style={active ? [styles.screen, { opacity: fade }] : styles.screen}
              >
                <TabScreen tab={tab} />
              </Animated.View>
            </Screen>
          );
        })}
      </ScreenContainer>
      <BottomNav active={activeTab} onChange={changeTab} onCheckin={openCheckin} />
      <ExitConfirmModal
        visible={askExit}
        onStay={() => setAskExit(false)}
        onExit={() => BackHandler.exitApp()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  body: { flex: 1 },
  layer: { ...StyleSheet.absoluteFillObject },
  screen: { flex: 1 },
});
