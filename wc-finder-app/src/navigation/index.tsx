import { useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { enableFreeze } from "react-native-screens";
import { Toast } from "../components/Toast";
import { NotiDialog } from "../components/NotiDialog";
import { PermissionDialog } from "../components/PermissionDialog";
import { AffiliateDiscoverScreen } from "../screens/AffiliateDiscoverScreen";
import { AffiliateProductDetailScreen } from "../screens/AffiliateProductDetailScreen";
import { DirectionsScreen } from "../screens/DirectionsScreen";
import { CheckinScreen } from "../screens/CheckinScreen";
import { ForgotPasswordScreen } from "../screens/ForgotPasswordScreen";
import { HelpScreen } from "../screens/HelpScreen";
import { HistoryScreen } from "../screens/HistoryScreen";
import { LegalScreen } from "../screens/LegalScreen";
import { LeaderboardScreen } from "../screens/LeaderboardScreen";
import { LoginScreen } from "../screens/LoginScreen";
import { RegisterScreen } from "../screens/RegisterScreen";
import { MainTabs } from "../screens/MainTabs";
import { NearbyMapScreen } from "../screens/NearbyMapScreen";
import { OnboardingScreen } from "../screens/OnboardingScreen";
import { SearchScreen } from "../screens/SearchScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { SplashScreen } from "../screens/SplashScreen";
import { ToiletDetailScreen } from "../screens/ToiletDetailScreen";
import { colors } from "../theme";
import { flushPendingLoginKick, navigationRef } from "./ref";
import type { RootStackParamList } from "./types";

enableFreeze(true);

const Stack = createNativeStackNavigator<RootStackParamList>();

export function Navigation() {
  const [routeName, setRouteName] = useState<string | undefined>();
  const syncRoute = () => {
    const name = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()?.name
      : undefined;
    setRouteName((prev) => (prev === name ? prev : name));
  };
  return (
    <NavigationContainer
      ref={navigationRef}
      onReady={() => {
        flushPendingLoginKick();
        syncRoute();
      }}
      onStateChange={syncRoute}
    >
      <Stack.Navigator initialRouteName="Splash" screenOptions={{ headerShown: false, freezeOnBlur: true }}>
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="Forgot" component={ForgotPasswordScreen} />
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen
          name="NearbyMap"
          component={NearbyMapScreen}
          options={{
            animation: "slide_from_right",
            gestureEnabled: true,
            contentStyle: { backgroundColor: colors.surfaceTint },
          }}
        />
        <Stack.Screen name="Search" component={SearchScreen} />
        <Stack.Screen
          name="Detail"
          component={ToiletDetailScreen}
          options={{ title: "Chi tiết WC" }}
        />
        <Stack.Screen
          name="Directions"
          component={DirectionsScreen}
          options={{ title: "Chỉ đường" }}
        />
        {/* Check-in là screen thường trong stack (không dùng RN Modal):
            Modal tạo dialog window riêng, vùng footer dính đáy không nhận
            touch trên một số máy Android 15 edge-to-edge. */}
        <Stack.Screen
          name="Checkin"
          component={CheckinScreen}
          options={{ animation: "slide_from_bottom" }}
        />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: "Cài đặt" }}
        />
        <Stack.Screen
          name="AffiliateDiscover"
          component={AffiliateDiscoverScreen}
          options={{ title: "Góc tiện ích" }}
        />
        <Stack.Screen
          name="AffiliateProduct"
          component={AffiliateProductDetailScreen}
          options={{ title: "Chi tiết sản phẩm" }}
        />
        <Stack.Screen
          name="History"
          component={HistoryScreen}
          options={{ title: "Lịch sử hoạt động" }}
        />
        <Stack.Screen
          name="Leaderboard"
          component={LeaderboardScreen}
          options={{ title: "Bảng xếp hạng" }}
        />
        <Stack.Screen
          name="Help"
          component={HelpScreen}
          options={{ title: "Trợ giúp & hỗ trợ" }}
        />
        <Stack.Screen
          name="Legal"
          component={LegalScreen}
          options={{ title: "Thông tin pháp lý" }}
        />
      </Stack.Navigator>
      {/* Toast + popup xác nhận hiện trên mọi màn hình. */}
      <Toast routeName={routeName} />
      <NotiDialog />
      <PermissionDialog />
    </NavigationContainer>
  );
}
