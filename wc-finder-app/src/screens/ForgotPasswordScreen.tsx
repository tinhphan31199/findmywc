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
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import {
  authErrorMessage,
  requestPasswordReset,
  resetPassword,
} from "../services/auth";
import {
  EMAIL_MAX,
  PASSWORD_MAX,
  sanitizeDigits,
  validateEmail,
  validateOtp,
  validatePassword,
  validatePasswordConfirm,
} from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";
import { BackButton } from "../components/icons";
import { ArtButton } from "../components/ArtButton";
import { ArtTile } from "../components/ArtTile";
import { FORGOT_HERO } from "../assets/heroArtSource";
import { useNotiDialog } from "../stores/dialog";

type Props = NativeStackScreenProps<RootStackParamList, "Forgot">;

const RESEND_COOLDOWN = 60;

export function ForgotPasswordScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const goBackStep = () => {
    if (step === "code") {
      setStep("email");
      setError(null);
      return;
    }
    navigation.goBack();
  };

  const sendCode = async () => {
    const mail = email.trim();
    const mailError = validateEmail(mail);
    if (mailError) {
      setError(mailError);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await requestPasswordReset(mail);
      setStep("code");
      setCooldown(RESEND_COOLDOWN);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    const otpError = validateOtp(code);
    if (otpError) {
      setError(otpError);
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
      const mail = email.trim();
      await resetPassword(mail, code, password);
      useNotiDialog.getState().show({
        title: "Đặt lại mật khẩu thành công",
        body: "Mật khẩu mới đã được lưu. Đăng nhập ngay nhé!",
        actions: [
          {
            label: "Đăng nhập",
            onPress: () => navigation.replace("Login", { email: mail }),
          },
        ],
      });
    } catch (e) {
      setError(
        authErrorMessage(e, "Mã xác nhận chưa đúng hoặc đã hết hạn."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Pastel blobs nền, cùng họ Login/Splash. */}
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
          <BackButton onPress={goBackStep} />

          {/* Mascot + headline theo bước (trấn an user đang bí mật khẩu). */}
          <ArtTile
            source={FORGOT_HERO.source}
            size={84}
            radius={28}
            style={styles.mascot}
          />
          <Text style={styles.title}>
            {step === "email" ? "Quên mật khẩu?" : "Đặt lại mật khẩu"}
          </Text>
          <Text style={styles.desc}>
            {step === "email"
              ? "Đừng lo! Nhập email để nhận mã xác nhận 6 số."
              : `Mã đã gửi tới ${email.trim()} — nhập mã rồi tạo mật khẩu mới nhé.`}
          </Text>

          {/* Tiến trình 2 bước: visual timeline thay vì text khô. */}
          <View style={styles.steps}>
            <View
              style={[
                styles.stepPill,
                step === "code" ? styles.stepDone : styles.stepActive,
              ]}
            >
              <Text style={[styles.stepText, styles.stepTextActive]}>
                {step === "code" ? "✓ Email" : "1 · Email"}
              </Text>
            </View>
            <View style={styles.stepLine} />
            <View style={[styles.stepPill, step === "code" && styles.stepActive]}>
              <Text
                style={[styles.stepText, step === "code" && styles.stepTextActive]}
              >
                2 · Mật khẩu mới
              </Text>
            </View>
          </View>

          {step === "email" ? (
            <View style={styles.form}>
              <View style={styles.field}>
                <Text style={styles.label}>Email đăng ký</Text>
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
                  returnKeyType="send"
                  onSubmitEditing={sendCode}
                />
              </View>
            </View>
          ) : (
            <View style={styles.form}>
              <View style={styles.field}>
                <Text style={styles.label}>Mã xác nhận 6 số</Text>
                <TextInput
                  style={[styles.input, styles.code]}
                  placeholder="• • • • • •"
                  placeholderTextColor={colors.muted}
                  value={code}
                  onChangeText={(v) => {
                    setCode(sanitizeDigits(v));
                    if (error) setError(null);
                  }}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={6}
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => passwordRef.current?.focus()}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Mật khẩu mới</Text>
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
                <Text style={styles.label}>Nhập lại mật khẩu mới</Text>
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
                  onSubmitEditing={submitReset}
                />
              </View>
            </View>
          )}

          {error ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <ArtButton
            art={
              busy
                ? step === "email"
                  ? "forgotBusyEmail"
                  : "forgotBusyReset"
                : step === "email"
                  ? "forgotEmail"
                  : "forgotReset"
            }
            onPress={step === "email" ? sendCode : submitReset}
            disabled={busy}
            accessibilityLabel={
              step === "email" ? "Gửi mã xác nhận" : "Lưu mật khẩu mới"
            }
            fluid
          />

          {step === "code" ? (
            <TouchableOpacity
              onPress={sendCode}
              disabled={busy || cooldown > 0}
              style={styles.resendWrap}
              accessibilityRole="button"
              accessibilityLabel={
                cooldown > 0 ? `Gửi lại mã sau ${cooldown} giây` : "Gửi lại mã xác nhận"
              }
            >
              <Text style={[styles.resend, cooldown > 0 && styles.resendOff]}>
                {cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : "Chưa nhận mã? Gửi lại"}
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            onPress={goBackStep}
            style={styles.backLink}
            accessibilityRole="button"
            accessibilityLabel={
              step === "code" ? "Đổi email khác" : "Quay lại đăng nhập"
            }
          >
            <Text style={styles.backText}>
              {step === "code" ? "Đổi email khác" : "Quay lại đăng nhập"}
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
  // Tiến trình bước: bước hiện tại viền aqua nổi, bước xong nền mint.
  steps: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepPill: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingVertical: 8,
    alignItems: "center",
  },
  stepActive: { backgroundColor: colors.accentSoft, borderColor: outline.aqua30 },
  stepDone: { backgroundColor: colors.mintBg, borderColor: colors.mint },
  stepLine: { width: 16, height: 2, borderRadius: 1, backgroundColor: colors.aqua },
  stepText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.semiBold, color: colors.body },
  stepTextActive: { color: colors.primaryDark, fontWeight: "700", fontFamily: fonts.bold },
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
  // OTP: chữ lớn, giãn cách, căn giữa — dễ đọc từng số.
  code: {
    textAlign: "center",
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    letterSpacing: 8,
    paddingLeft: 8 + spacing.lg,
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
  resendWrap: { minHeight: 44, justifyContent: "center" },
  resend: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    textAlign: "center",
  },
  resendOff: { color: colors.body, fontWeight: "400", fontFamily: fonts.regular },
  backLink: { minHeight: 44, justifyContent: "center" },
  backText: {
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
