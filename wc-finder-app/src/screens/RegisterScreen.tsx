import { useRef, useState } from "react";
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
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { authErrorMessage, register } from "../services/auth";
import { useSession } from "../stores/session";
import {
  leaveAuthFlow,
  schedulePendingAuthAction,
  takePendingAuthAction,
} from "../utils/authFlow";
import {
  EMAIL_MAX,
  PASSWORD_MAX,
  validateEmail,
  validatePassword,
  validatePasswordConfirm,
} from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";
import { BackButton } from "../components/icons";
import { ArtButton } from "../components/ArtButton";
import { ArtTile } from "../components/ArtTile";
import { REGISTER_HERO } from "../assets/heroArtSource";

type Props = NativeStackScreenProps<RootStackParamList, "Register">;

export function RegisterScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const completeOnboarding = useSession((s) => s.completeOnboarding);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const mail = email.trim();
    const mailError = validateEmail(mail);
    if (mailError) {
      setError(mailError);
      return;
    }
    const passError =
      validatePassword(password) ?? validatePasswordConfirm(password, confirm);
    if (passError) {
      setError(passError);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await register(mail, password);
      const pending = takePendingAuthAction();
      completeOnboarding();
      leaveAuthFlow(navigation);
      schedulePendingAuthAction(pending);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Pastel blobs nền, cùng họ Login/Forgot/Splash. */}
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
              paddingTop: insets.top + spacing.sm,
              paddingBottom: Math.max(insets.bottom, spacing.xl),
              paddingLeft: spacing.xl + insets.left,
              paddingRight: spacing.xl + insets.right,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <BackButton onPress={() => navigation.goBack()} />

          {/* Chào new user: mascot + lời hứa giá trị, minimal options. */}
          <ArtTile
            source={REGISTER_HERO.source}
            size={84}
            radius={28}
            style={styles.mascot}
          />
          <Text style={styles.title}>Tạo tài khoản miễn phí</Text>
          <Text style={styles.desc}>
            30 giây thôi — lưu WC yêu thích, đánh giá và giúp cộng đồng nhé!
          </Text>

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
                  placeholder="Từ 8 ký tự"
                  placeholderTextColor={colors.muted}
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (error) setError(null);
                  }}
                  secureTextEntry={!showPw}
                  textContentType="newPassword"
                  autoComplete="password-new"
                  maxLength={PASSWORD_MAX}
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => confirmRef.current?.focus()}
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
            <View style={styles.field}>
              <Text style={styles.label}>Nhập lại mật khẩu</Text>
              <TextInput
                ref={confirmRef}
                style={styles.input}
                placeholder="Giống hệt ô trên"
                placeholderTextColor={colors.muted}
                value={confirm}
                onChangeText={(v) => {
                  setConfirm(v);
                  if (error) setError(null);
                }}
                secureTextEntry={!showPw}
                textContentType="newPassword"
                autoComplete="password-new"
                maxLength={PASSWORD_MAX}
                returnKeyType="go"
                onSubmitEditing={submit}
              />
            </View>
          </View>

          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <ArtButton
            art={busy ? "registerSubmitBusy" : "registerSubmit"}
            onPress={submit}
            disabled={busy}
            accessibilityLabel="Đăng ký ngay"
            fluid
          />

          <Text style={styles.terms}>
            Bấm Đăng ký là bạn đồng ý với{" "}
            <Text
              style={styles.link}
              onPress={() => navigation.navigate("Legal", { doc: "terms" })}
              suppressHighlighting
              accessibilityRole="link"
            >
              Điều khoản sử dụng
            </Text>{" "}
            và{" "}
            <Text
              style={styles.link}
              onPress={() => navigation.navigate("Legal", { doc: "privacy" })}
              suppressHighlighting
              accessibilityRole="link"
            >
              Chính sách bảo mật
            </Text>{" "}
            của Flushy
          </Text>

          <TouchableOpacity
            onPress={() => navigation.goBack()}
            disabled={busy}
            style={styles.signinWrap}
            accessibilityRole="button"
            accessibilityLabel="Đã có tài khoản, đăng nhập"
          >
            <Text style={styles.signin}>
              Đã có tài khoản? <Text style={styles.signinHot}>Đăng nhập</Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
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
  mascot: { alignSelf: "center" },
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
  form: { gap: 12, minWidth: 0 },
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
  terms: {
    color: colors.body,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
  link: {
    color: colors.primaryDark,
    fontFamily: fonts.semiBold,
    textDecorationLine: "underline",
  },
  signinWrap: { minHeight: 44, justifyContent: "center" },
  signin: {
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
  signinHot: { color: colors.primaryDark, fontWeight: "700", fontFamily: fonts.bold },
});
