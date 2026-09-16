import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { healthCheck } from "../services/api";
import { useSession } from "../stores/session";
import { colors, fonts } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Splash">;

export function SplashScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const loaded = useSession((s) => s.loaded);
  const hasOnboarded = useSession((s) => s.hasOnboarded);
  const signedIn = useSession((s) => s.signedIn);
  const load = useSession((s) => s.load);
  const completeOnboarding = useSession((s) => s.completeOnboarding);
  const [apiOk, setApiOk] = useState<boolean | null>(null);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let alive = true;
    healthCheck()
      .then(() => alive && setApiOk(true))
      .catch(() => alive && setApiOk(false));
    return () => {
      alive = false;
    };
  }, []);

  const start = () => {
    if (!hasOnboarded) navigation.replace("Onboarding");
    else if (!signedIn) navigation.replace("Login");
    else navigation.replace("Main");
  };

  const goLogin = () => {
    completeOnboarding();
    navigation.replace("Login");
  };

  return (
    <ImageBackground
      source={require("../../assets/splash-bg.png")}
      style={styles.bg}
      resizeMode="cover"
    >
      {/* Cụm thông tin nửa trên: logo + tên + slogan, căn giữa, chữ trắng */}
      <View
        style={[
          styles.top,
          {
            paddingTop: insets.top + 72,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <Image
          source={require("../../assets/logo.png")}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.name}>WC Finder</Text>
        <Text style={styles.tagline}>
          Tìm nhà vệ sinh gần bạn nhanh chóng,{"\n"}tiện lợi
        </Text>
      </View>

      {/* Cụm nút góc dưới: Bắt đầu pill + Đăng nhập text */}
      <View
        style={[
          styles.bottom,
          {
            paddingBottom: Math.max(insets.bottom, 40),
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <TouchableOpacity
          onPress={start}
          activeOpacity={0.85}
          style={styles.button}
          disabled={!loaded}
        >
          {loaded ? (
            <Text style={styles.buttonText}>Bắt đầu</Text>
          ) : (
            <ActivityIndicator color="#ffffff" />
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={goLogin}
          activeOpacity={0.7}
          disabled={!loaded}
        >
          <Text style={styles.loginLink}>Đăng nhập</Text>
        </TouchableOpacity>
        {apiOk !== null && (
          <Text style={[styles.apiStatus, apiOk ? styles.apiOk : styles.apiDown]}>
            {apiOk ? "● Máy chủ sẵn sàng" : "○ Không kết nối được máy chủ"}
          </Text>
        )}
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1 },
  top: {
    flex: 1,
    alignItems: "center",
    width: 240,
    alignSelf: "center",
    gap: 12,
  },
  logo: {
    width: 58,
    height: 58,
  },
  name: {
    fontSize: 46,
    fontWeight: "700", fontFamily: fonts.bold,
    color: "#ffffff",
    textAlign: "center",
    textShadowColor: "rgba(0, 0, 0, 0.25)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  tagline: {
    fontSize: 24,
    fontWeight: "400", fontFamily: fonts.regular,
    color: "#ffffff",
    textAlign: "center",
    opacity: 0.95,
    textShadowColor: "rgba(0, 0, 0, 0.25)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  bottom: {
    width: 240,
    alignSelf: "center",
    alignItems: "stretch",
    gap: 12,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 20, lineHeight: 26 },
  loginLink: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "600", fontFamily: fonts.semiBold,
    textAlign: "center",
    textShadowColor: "rgba(0, 0, 0, 0.25)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  apiStatus: {
    fontSize: 12,
    textAlign: "center",
    textShadowColor: "rgba(0, 0, 0, 0.25)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  apiOk: { color: "#bbf7d0" },
  apiDown: { color: "#fecaca" },
});
