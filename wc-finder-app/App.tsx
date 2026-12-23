import { GestureHandlerRootView } from "react-native-gesture-handler";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useEffect } from "react";
import mobileAds from "react-native-google-mobile-ads";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Navigation } from "./src/navigation";
import { ErrorBoundary } from "./src/components/ErrorBoundary";
import { useOTAUpdate } from "./src/hooks/useOTAUpdate";
import { reportClientError } from "./src/services/clientErrors";
import { colors } from "./src/theme";

// Lỗi JS chưa được bắt (event handler, promise ngoài React...) không đi qua
// ErrorBoundary: bọc global handler của RN để báo về server rồi chuyển tiếp
// handler cũ (log/redbox/dev). Chỉ gắn một lần khi module nạp.
type GlobalErrorHandler = (error: Error, isFatal?: boolean) => void;
const errorUtils = (
  globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler?: () => GlobalErrorHandler;
      setGlobalHandler?: (fn: GlobalErrorHandler) => void;
    };
  }
).ErrorUtils;
if (errorUtils?.setGlobalHandler) {
  const previous = errorUtils.getGlobalHandler?.();
  errorUtils.setGlobalHandler((error, isFatal) => {
    reportClientError(isFatal ? "js_fatal" : "js_error", error);
    previous?.(error, isFatal);
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});

export default App;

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
