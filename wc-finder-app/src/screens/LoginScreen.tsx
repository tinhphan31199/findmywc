import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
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
  googleNativeScheme,
  isExpoGo,
  login,
  loginWithGoogle,
} from "../services/auth";
import {
  EMAIL_MAX,
  PASSWORD_MAX,
  validateEmail,
} from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";
import { noti } from "../utils/noti";
import { ensureToken } from "../services/session";
import { useSession } from "../stores/session";
import { LOGIN_HERO } from "../assets/heroArtSource";
import { ArtButton } from "../components/ArtButton";
import { ArtTile } from "../components/ArtTile";
import { BackButton } from "../components/icons";
import {
  clearPendingAuthAction,
  leaveAuthFlow,
  schedulePendingAuthAction,
  takePendingAuthAction,
} from "../utils/authFlow";

WebBrowser.maybeCompleteAuthSession();

type Props = NativeStackScreenProps<RootStackParamList, "Login">;

export function LoginScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  // Bị đá về đây do phiên hết hạn: báo rõ lý do và điền sẵn email cũ.
  const expired = route.params?.reason === "expired";
  const passwordRef = useRef<TextInput>(null);
  const [email, setEmail] = useState(route.params?.email ?? "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState<"login" | "google" | null>(null);
  const [guestBusy, setGuestBusy] = useState(false);
  const completeOnboarding = useSession((s) => s.completeOnboarding);

  // Google hook throws when no client ID is set, so the button lives in
  // a child component rendered only after Client IDs are configured.
  const googleConfigured = Boolean(
    Platform.OS === "ios"
      ? GOOGLE_IOS_CLIENT_ID
      : Platform.OS === "android"
        ? GOOGLE_ANDROID_CLIENT_ID
        : GOOGLE_WEB_CLIENT_ID,
  );
  const showGoogle = googleConfigured || __DEV__;
  const [error, setError] = useState<string | null>(null);

  const finishAuth = () => {
    const pending = takePendingAuthAction();
    completeOnboarding();
    leaveAuthFlow(navigation);
    schedulePendingAuthAction(pending);
  };

  const enterAsGuest = () => {
    clearPendingAuthAction();
    completeOnboarding();
    navigation.reset({ index: 0, routes: [{ name: "Main" }] });
  };

  useEffect(
    () => () => {
      if (!useSession.getState().signedIn) clearPendingAuthAction();
    },
    [],
  );

  const needFields = () => {
    const mailError = validateEmail(email);
    if (mailError) {
      setError(mailError);
      return false;
    }
    if (!password) {
      setError("Vui lòng nhập mật khẩu.");
      return false;
    }
    return true;
  };

  const submitLogin = async () => {
    if (!needFields()) return;
    setError(null);
    setBusy("login");
    try {
      await login(email, password, remember);
      finishAuth();
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const googleUnconfigured = () => {
    noti(
      "Chưa thể đăng nhập Google",
      "Đăng nhập bằng Google tạm thời chưa sẵn sàng. Bạn có thể đăng nhập bằng email.",
    );
  };

  // Vào thẳng Home như nút Bắt đầu ở Splash: tạo token ẩn danh,
  // chỉ bắt login khi dùng tính năng cần tài khoản.
  const continueAsGuest = async () => {
    if (busy !== null || guestBusy) return;
    setGuestBusy(true);
    try {
      await ensureToken();
    } catch {
      // Offline: vẫn vào Home được.
    }
    enterAsGuest();
  };

  const canGoBack = navigation.canGoBack();

  return (
    <View style={styles.root}>
      {/* Pastel blobs nền, cùng họ Splash. */}
      <View style={[styles.blob, styles.blobAqua]} />
      <View style={[styles.blob, styles.blobMint]} />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            {
              paddingTop: insets.top + (canGoBack ? spacing.sm : 40),
              paddingBottom: Math.max(insets.bottom, spacing.xl),
              paddingLeft: spacing.xl + insets.left,
              paddingRight: spacing.xl + insets.right,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {canGoBack ? <BackButton onPress={() => navigation.goBack()} /> : null}

          {/* Chào mừng: mascot mini + headline thân thiện. */}
          <ArtTile
            source={LOGIN_HERO.source}
            size={84}
            radius={28}
            style={styles.mascot}
          />
          <Text style={styles.title}>Chào mừng trở lại</Text>
          <Text style={styles.desc}>
            Đăng nhập để tìm WC sạch gần bạn
          </Text>

          {expired ? (
            <View style={styles.expiredBox} accessibilityRole="alert">
              <Text style={styles.expiredText}>
                Hết phiên đăng nhập. Vui lòng đăng nhập lại để tiếp tục.
              </Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                placeholder="ban@example.com"
                placeholderTextColor={colors.muted}
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (error) setError(null);
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                autoComplete="email"
                maxLength={EMAIL_MAX}
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Mật khẩu</Text>
              <View style={styles.pwWrap}>
                <TextInput
                  ref={passwordRef}
                  style={styles.pwInput}
                  placeholder="••••••••"
                  placeholderTextColor={colors.muted}
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (error) setError(null);
                  }}
                  secureTextEntry={!showPw}
                  textContentType="password"
                  autoComplete="password"
                  maxLength={PASSWORD_MAX}
                  returnKeyType="go"
                  onSubmitEditing={submitLogin}
                />
                <TouchableOpacity
                  onPress={() => setShowPw((s) => !s)}
                  hitSlop={8}
                  style={styles.peek}
                  accessibilityRole="button"
                  accessibilityLabel={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  <Text style={styles.peekText}>{showPw ? "Ẩn" : "Hiện"}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.row}>
            <TouchableOpacity
              onPress={() => setRemember((r) => !r)}
              activeOpacity={0.7}
              style={styles.remember}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: remember }}
              accessibilityLabel="Ghi nhớ đăng nhập"
            >
              <View style={[styles.box, remember && styles.boxOn]}>
                {remember ? <Text style={styles.tick}>✓</Text> : null}
              </View>
              <Text style={styles.rememberText}>Ghi nhớ tôi</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => navigation.navigate("Forgot")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Quên mật khẩu"
            >
              <Text style={styles.forgot}>Quên mật khẩu?</Text>
            </TouchableOpacity>
          </View>

          <ArtButton
            art={busy === "login" ? "loginSubmitBusy" : "loginSubmit"}
            onPress={submitLogin}
            disabled={busy !== null}
            accessibilityLabel="Đăng nhập"
            fluid
          />

          {showGoogle ? (
            <>
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.divider}>hoặc</Text>
                <View style={styles.dividerLine} />
              </View>

              {googleConfigured ? (
                <GoogleSignInButton
                  disabled={busy !== null}
                  remember={remember}
                  onBusyChange={(b) => setBusy(b ? "google" : null)}
                  onError={setError}
                  onSuccess={finishAuth}
                />
              ) : (
                <>
                  <ArtButton
                    art="loginGoogle"
                    onPress={googleUnconfigured}
                    disabled={busy !== null}
                    accessibilityLabel="Tiếp tục với Google"
                    style={styles.googleOff}
                    fluid
                  />
                  <Text style={styles.hint}>
                    Nút Google sẽ bật sau khi cấu hình Client ID trong .env
                  </Text>
                </>
              )}
            </>
          ) : null}

          <TouchableOpacity
            onPress={() => navigation.navigate("Register")}
            disabled={busy !== null}
            style={styles.signupWrap}
            accessibilityRole="button"
            accessibilityLabel="Chưa có tài khoản, đăng ký ngay"
          >
            <Text style={styles.signup}>
              Chưa có tài khoản? <Text style={styles.signupHot}>Đăng ký ngay</Text>
            </Text>
          </TouchableOpacity>

          {/* Vào dùng ngay không cần tài khoản (giống nút Bắt đầu ở Splash). */}
          <TouchableOpacity
            onPress={continueAsGuest}
            disabled={busy !== null || guestBusy}
            style={styles.guestWrap}
            accessibilityRole="button"
            accessibilityLabel="Bắt đầu tìm WC ngay"
          >
            <Text style={styles.guest}>
              {guestBusy ? "Đang chuẩn bị..." : "Bắt đầu tìm WC ngay →"}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// Separate component so the Google hook (which throws without a client ID)
// is only ever mounted when Client IDs are configured.
function GoogleSignInButton({
  disabled,
  remember,
  onBusyChange,
  onError,
  onSuccess,
}: {
  disabled: boolean;
  remember: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (msg: string) => void;
  onSuccess: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // Redirect scheme native: iOS = reversed client ID, Android = "wcfinder"
  // (xem googleNativeScheme). Trong Expo Go không có scheme custom nên
  // chặn ngay bằng thông báo rõ ràng thay vì để Google trả lỗi 400.
  const googleScheme = googleNativeScheme(Platform.OS === "ios" ? "ios" : "android");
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
    loginWithGoogle(idToken, remember)
      .then(onSuccess)
      .catch((e) => fail(authErrorMessage(e, "Đăng nhập Google thất bại.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gResponse]);

  return (
    <ArtButton
      art={busy ? "loginGoogleBusy" : "loginGoogle"}
      onPress={() => {
        // Expo Go không intercept được redirect scheme custom -> Google
        // luôn trả 400. Chặn sớm, hướng user sang dev build / email login.
        if (isExpoGo()) {
          onError(
            "Đăng nhập Google không hỗ trợ trên Expo Go. Vui lòng dùng Email/Mật khẩu hoặc bản cài đặt chính thức.",
          );
          return;
        }
        onError("");
        setBusy(true);
        onBusyChange(true);
        gPrompt().catch(() => {
          setBusy(false);
          onBusyChange(false);
        });
      }}
      disabled={disabled || busy || !gRequest}
      accessibilityLabel="Tiếp tục với Google"
      fluid
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  blob: { position: "absolute", opacity: 0.5 },
  blobAqua: {
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: colors.aqua,
    top: -80,
    right: -70,
  },
  blobMint: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.mint,
    bottom: -60,
    left: -60,
  },
  scroll: { flexGrow: 1, gap: 16, minWidth: 0 },
  // Mascot chào mừng: ArtTile tự có khung trắng + bóng đổ.
  mascot: { alignSelf: "center", marginTop: 8 },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  desc: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.body,
    fontFamily: fonts.regular,
    textAlign: "center",
    marginTop: -8,
  },
  form: { gap: 12, minWidth: 0, marginTop: 8 },
  field: { gap: 8, minWidth: 0 },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
    marginLeft: 4,
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    height: 52,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
  },
  pwWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    height: 52,
    paddingLeft: spacing.lg,
    paddingRight: 8,
  },
  pwInput: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
    height: 50,
  },
  peek: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  peekText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  errorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: 16,
    padding: 12,
  },
  error: {
    color: colors.errorText,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
  expiredBox: {
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: 16,
    padding: 12,
  },
  expiredText: {
    color: colors.amber,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
  },
  remember: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  boxOn: { borderColor: colors.primaryDark, backgroundColor: colors.primary },
  tick: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.surface,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  rememberText: { color: colors.body, fontSize: 14, lineHeight: 20, fontFamily: fonts.regular },
  forgot: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
  },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.line },
  divider: {
    color: colors.body,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
  },
  googleOff: { opacity: 0.7 },
  hint: { color: colors.body, fontSize: 12, lineHeight: 16, textAlign: "center", fontFamily: fonts.regular },
  signupWrap: { minHeight: 44, justifyContent: "center" },
  signup: {
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
  signupHot: { color: colors.primaryDark, fontWeight: "700", fontFamily: fonts.bold },
  // Vào dùng ngay: link phụ dưới cùng, cùng họ với link Splash.
  guestWrap: {
    minHeight: 44,
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 8,
  },
  guest: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
});
