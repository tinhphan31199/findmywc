import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Toast } from "../components/Toast";
import { NotiDialog } from "../components/NotiDialog";
import { DirectionsScreen } from "../screens/DirectionsScreen";
import { ForgotPasswordScreen } from "../screens/ForgotPasswordScreen";
import { HelpScreen } from "../screens/HelpScreen";
import { HistoryScreen } from "../screens/HistoryScreen";
import { LoginScreen } from "../screens/LoginScreen";
import { RegisterScreen } from "../screens/RegisterScreen";
import { MainTabs } from "../screens/MainTabs";
import { OnboardingScreen } from "../screens/OnboardingScreen";
import { SearchScreen } from "../screens/SearchScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { SplashScreen } from "../screens/SplashScreen";
import { ToiletDetailScreen } from "../screens/ToiletDetailScreen";
import type { RootStackParamList } from "./types";

const Stack = createNativeStackNavigator<RootStackParamList>();

export function Navigation() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Splash" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="Forgot" component={ForgotPasswordScreen} />
        <Stack.Screen name="Main" component={MainTabs} />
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
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: "Cài đặt" }}
        />
        <Stack.Screen
          name="History"
          component={HistoryScreen}
          options={{ title: "Lịch sử hoạt động" }}
        />
        <Stack.Screen
          name="Help"
          component={HelpScreen}
          options={{ title: "Trợ giúp & hỗ trợ" }}
        />
      </Stack.Navigator>
      {/* Toast + popup xác nhận hiện trên mọi màn hình. */}
      <Toast />
      <NotiDialog />
    </NavigationContainer>
  );
}
