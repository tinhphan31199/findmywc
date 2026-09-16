import { useEffect, useState } from "react";
import {
  Alert,
  Image,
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
import { colors, fonts, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Forgot">;

const RESEND_COOLDOWN = 60;

export function ForgotPasswordScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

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
      await resetPassword(email, code, password);
      Alert.alert("Thành công", "Đổi mật khẩu thành công, hãy đăng nhập.", [
        { text: "Đăng nhập", onPress: () => navigation.replace("Login") },
      ]);
    } catch (e) {
      setError(
        authErrorMessage(e, "Mã xác nhận chưa đúng hoặc đã hết hạn."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + 62,
          paddingBottom: Math.max(insets.bottom, spacing.xl),
          paddingLeft: spacing.xl + insets.left,
          paddingRight: spacing.xl + insets.right,
        },
      ]}
    >
      <Image
        source={require("../../assets/logo.png")}
        style={styles.logo}
        resizeMode="contain"
      />
      <Text style={styles.title}>Quên mật khẩu</Text>
      <Text style={styles.desc}>
        {step === "email"
          ? "Nhập email để nhận mã đặt lại mật khẩu"
          : `Mã 6 số đã gửi tới ${email.trim()}`}
      </Text>

      {step === "email" ? (
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={EMAIL_MAX}
          />
        </View>
      ) : (
        <View style={styles.form}>
          <TextInput
            style={[styles.input, styles.code]}
            placeholder="Mã 6 số"
            placeholderTextColor={colors.muted}
            value={code}
            onChangeText={(v) => setCode(sanitizeDigits(v))}
            keyboardType="number-pad"
            maxLength={6}
          />
          <TextInput
            style={styles.input}
            placeholder="Mật khẩu mới (từ 6 ký tự)"
            placeholderTextColor={colors.muted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            maxLength={PASSWORD_MAX}
          />
          <TextInput
            style={styles.input}
            placeholder="Nhập lại mật khẩu mới"
            placeholderTextColor={colors.muted}
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            maxLength={PASSWORD_MAX}
          />
        </View>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity
        onPress={step === "email" ? sendCode : submitReset}
        activeOpacity={0.85}
        style={styles.button}
        disabled={busy}
      >
        <Text style={styles.buttonText}>
          {busy
            ? "Đang xử lý..."
            : step === "email"
              ? "Gửi mã"
              : "Đổi mật khẩu"}
        </Text>
      </TouchableOpacity>

      {step === "code" ? (
        <TouchableOpacity
          onPress={sendCode}
          disabled={busy || cooldown > 0}
        >
          <Text style={[styles.resend, cooldown > 0 && styles.resendOff]}>
            {cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : "Gửi lại mã"}
          </Text>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        onPress={() =>
          step === "code" ? setStep("email") : navigation.goBack()
        }
        disabled={busy}
      >
        <Text style={styles.back}>
          {step === "code" ? "Đổi email khác" : "Quay lại đăng nhập"}
        </Text>
      </TouchableOpacity>
    </View>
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
  logo: {
    width: 56,
    height: 56,
  },
  title: { fontSize: 22, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink },
  desc: { fontSize: 12, color: colors.muted, textAlign: "center" },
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
  code: {
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "700", fontFamily: fonts.bold,
    letterSpacing: 6,
  },
  error: { color: colors.danger, fontSize: 12, textAlign: "center" },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 42,
    justifyContent: "center",
    alignSelf: "stretch",
    alignItems: "center",
  },
  buttonText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  resend: { color: colors.primary, fontSize: 11, fontWeight: "700", fontFamily: fonts.bold },
  resendOff: { color: colors.muted, fontWeight: "400", fontFamily: fonts.regular },
  back: { color: colors.muted, fontSize: 11 },
});
