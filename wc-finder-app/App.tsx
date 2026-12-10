import { GestureHandlerRootView } from "react-native-gesture-handler";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/inter";
import { StatusBar } from "expo-status-bar";
import * as Sentry from "@sentry/react-native";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useEffect } from "react";
import mobileAds from "react-native-google-mobile-ads";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Navigation } from "./src/navigation";
import { ErrorBoundary } from "./src/components/ErrorBoundary";
import { useOTAUpdate } from "./src/hooks/useOTAUpdate";
import { initSentry } from "./src/services/sentry";
import { colors } from "./src/theme";

initSentry();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});

export default Sentry.wrap(App);

function App() {
  // Nạp Inter trước khi render để Android/iOS dùng chung một font,
  // tránh nhấp nháy đổi font (FOUT) lúc khởi động.
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  useOTAUpdate();
  // Khởi tạo Google Mobile Ads SDK 1 lần lúc app start (fail-soft: mất
  // mạng/lỗi thì banner tự trống, không ảnh hưởng phần còn lại).
  useEffect(() => {
    mobileAds()
      .initialize()
      .catch(() => {});
  }, []);
  if (!fontsLoaded) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <Navigation />
            <StatusBar style="dark" />
          </QueryClientProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  splash: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
