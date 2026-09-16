import { useState } from "react";
import {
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
import { authErrorMessage, register } from "../services/auth";
import {
  EMAIL_MAX,
  PASSWORD_MAX,
  validateEmail,
  validatePassword,
  validatePasswordConfirm,
} from "../utils/validation";
import { colors, fonts, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Register">;

export function RegisterScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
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
      navigation.replace("Main");
    } catch (e) {
      setError(authErrorMessage(e));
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
      <Text style={styles.title}>Tạo tài khoản</Text>
      <Text style={styles.desc}>Đăng ký để sử dụng WC Finder</Text>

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
        <TextInput
          style={styles.input}
          placeholder="Mật khẩu (từ 6 ký tự)"
          placeholderTextColor={colors.muted}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          maxLength={PASSWORD_MAX}
        />
        <TextInput
          style={styles.input}
          placeholder="Nhập lại mật khẩu"
          placeholderTextColor={colors.muted}
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          maxLength={PASSWORD_MAX}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity
        onPress={submit}
        activeOpacity={0.85}
        style={styles.button}
        disabled={busy}
      >
        <Text style={styles.buttonText}>
          {busy ? "Đang tạo tài khoản..." : "Đăng ký"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => navigation.goBack()}
        disabled={busy}
      >
        <Text style={styles.signin}>
          Đã có tài khoản? <Text style={styles.signinHot}>Đăng nhập</Text>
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
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 42,
    justifyContent: "center",
    alignSelf: "stretch",
    alignItems: "center",
  },
  buttonText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  signin: { color: colors.muted, fontSize: 11 },
  signinHot: { color: colors.primary, fontWeight: "700", fontFamily: fonts.bold },
});
