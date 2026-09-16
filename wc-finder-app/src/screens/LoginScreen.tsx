import { useEffect, useState } from "react";
import {
  Alert,
  Image,
  ImageBackground,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import {
  GOOGLE_ANDROID_CLIENT_ID,
  GOOGLE_IOS_CLIENT_ID,
  GOOGLE_WEB_CLIENT_ID,
  authErrorMessage,
  login,
  loginWithGoogle,
} from "../services/auth";
import { colors, fonts, spacing } from "../theme";

WebBrowser.maybeCompleteAuthSession();

type Props = NativeStackScreenProps<RootStackParamList, "Login">;

export function LoginScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"login" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Google hook throws when no client ID is set, so the button lives in
  // a child component rendered only after Client IDs are configured.
  const googleConfigured = Boolean(
    GOOGLE_WEB_CLIENT_ID && (GOOGLE_IOS_CLIENT_ID || GOOGLE_ANDROID_CLIENT_ID),
  );

  const needFields = () => {
    if (!email.trim() || !password) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập email và mật khẩu.");
      return false;
    }
    return true;
  };

  const submitLogin = async () => {
    if (!needFields()) return;
    setError(null);
    setBusy("login");
    try {
      await login(email, password);
      navigation.replace("Main");
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const googleUnconfigured = () => {
    Alert.alert(
      "Chưa cấu hình Google",
      "Thêm Client ID vào .env rồi restart Metro.",
    );
  };

  return (
    <ImageBackground
      source={require("../../assets/login-bg.png")}
      style={[
        styles.root,
        {
          paddingTop: insets.top + 62,
          paddingBottom: Math.max(insets.bottom, spacing.xl),
          paddingLeft: spacing.xl + insets.left,
          paddingRight: spacing.xl + insets.right,
        },
      ]}
      resizeMode="cover"
    >
      <Image
        source={require("../../assets/logo.png")}
        style={styles.logo}
        resizeMode="contain"
      />
      <Text style={styles.title}>Chào mừng trở lại</Text>
      <Text style={styles.desc}>Đăng nhập để tiếp tục sử dụng WC Finder</Text>

      <View style={styles.form}>
        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={colors.muted}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <TextInput
          style={styles.input}
          placeholder="Mật khẩu"
          placeholderTextColor={colors.muted}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity onPress={() => navigation.navigate("Forgot")}>
        <Text style={styles.forgot}>Quên mật khẩu?</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={submitLogin}
        activeOpacity={0.85}
        style={styles.button}
        disabled={busy !== null}
      >
        <Text style={styles.buttonText}>
          {busy === "login" ? "Đang đăng nhập..." : "Đăng nhập"}
        </Text>
      </TouchableOpacity>

      <Text style={styles.divider}>──────── hoặc ────────</Text>

      {googleConfigured ? (
        <GoogleSignInButton
          disabled={busy !== null}
          onBusyChange={(b) => setBusy(b ? "google" : null)}
          onError={setError}
          onSuccess={() => navigation.replace("Main")}
        />
      ) : (
        <>
          <TouchableOpacity
            onPress={googleUnconfigured}
            activeOpacity={0.85}
            style={[styles.google, styles.googleOff]}
            disabled={busy !== null}
          >
            <Text style={styles.googleText}>Tiếp tục với Google</Text>
          </TouchableOpacity>
          <Text style={styles.hint}>
            Nút Google sẽ bật sau khi cấu hình Client ID trong .env
          </Text>
        </>
      )}

      <TouchableOpacity
        onPress={() => navigation.navigate("Register")}
        disabled={busy !== null}
      >
        <Text style={styles.signup}>
          Chưa có tài khoản? <Text style={styles.signupHot}>Đăng ký</Text>
        </Text>
      </TouchableOpacity>
    </ImageBackground>
  );
}

// Separate component so the Google hook (which throws without a client ID)
// is only ever mounted when Client IDs are configured.
function GoogleSignInButton({
  disabled,
  onBusyChange,
  onError,
  onSuccess,
}: {
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (msg: string) => void;
  onSuccess: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // Native redirect scheme. Google iOS OAuth only redirects to the REVERSED
  // client ID scheme (registered in app.json ios.scheme); Android keeps
  // the "wcfinder" scheme. Override with EXPO_PUBLIC_GOOGLE_NATIVE_SCHEME.
  const googleScheme =
    process.env.EXPO_PUBLIC_GOOGLE_NATIVE_SCHEME ??
    (Platform.OS === "ios" && GOOGLE_IOS_CLIENT_ID
      ? `com.googleusercontent.apps.${GOOGLE_IOS_CLIENT_ID.split(".")[0]}`
      : "wcfinder");
  const [gRequest, gResponse, gPrompt] = Google.useIdTokenAuthRequest(
    {
      iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
      androidClientId: GOOGLE_ANDROID_CLIENT_ID || undefined,
      webClientId: GOOGLE_WEB_CLIENT_ID || undefined,
    },
    { native: googleScheme },
  );

  const fail = (msg: string) => {
    setBusy(false);
    onBusyChange(false);
    onError(msg);
  };

  useEffect(() => {
    if (!gResponse) return;
    if (gResponse.type !== "success") {
      if (gResponse.type === "error") fail("Đăng nhập Google thất bại.");
      else {
        setBusy(false);
        onBusyChange(false);
      }
      return;
    }
    const idToken = gResponse.params.id_token;
    if (!idToken || typeof idToken !== "string") {
      fail("Không nhận được Google ID token.");
      return;
    }
    loginWithGoogle(idToken)
      .then(onSuccess)
      .catch((e) => fail(authErrorMessage(e, "Đăng nhập Google thất bại.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gResponse]);

  return (
    <TouchableOpacity
      onPress={() => {
        onError("");
        setBusy(true);
        onBusyChange(true);
        gPrompt().catch(() => {
          setBusy(false);
          onBusyChange(false);
        });
      }}
      activeOpacity={0.85}
      style={styles.google}
      disabled={disabled || busy || !gRequest}
    >
      <Text style={styles.googleText}>
        {busy ? "Đang mở Google..." : "Tiếp tục với Google"}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: "center",
    gap: 18,
    minWidth: 0,
  },
  // App logo art (rounded corners baked in), pen size 56.
  logo: {
    width: 56,
    height: 56,
  },
  title: { fontSize: 22, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, textAlign: "center", flexShrink: 1 },
  desc: { fontSize: 12, color: colors.muted, textAlign: "center", flexShrink: 1 },
  form: { alignSelf: "stretch", gap: 12, minWidth: 0 },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    backgroundColor: colors.canvas,
    borderRadius: 12,
    paddingHorizontal: spacing.lg,
    height: 44,
    fontSize: 12,
    color: colors.ink,
  },
  error: { color: colors.danger, fontSize: 12, textAlign: "center" },
  forgot: { color: colors.primary, fontSize: 11 },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 42,
    justifyContent: "center",
    alignSelf: "stretch",
    alignItems: "center",
  },
  buttonText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  divider: { color: colors.muted, fontSize: 11 },
  google: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 999,
    height: 42,
    justifyContent: "center",
    alignSelf: "stretch",
    alignItems: "center",
  },
  googleOff: { opacity: 0.6 },
  googleText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: colors.primary, fontWeight: "700", fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  hint: { color: colors.muted, fontSize: 10, textAlign: "center" },
  signup: { color: colors.muted, fontSize: 11 },
  signupHot: { color: colors.primary, fontWeight: "700", fontFamily: fonts.bold },
});
