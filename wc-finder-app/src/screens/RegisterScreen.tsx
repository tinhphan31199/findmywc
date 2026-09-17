import { useState } from "react";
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
import {
  EMAIL_MAX,
  PASSWORD_MAX,
  validateEmail,
  validatePassword,
  validatePasswordConfirm,
} from "../utils/validation";
import { colors, fonts, spacing } from "../theme";
import { ToiletGlyph } from "../components/icons";

type Props = NativeStackScreenProps<RootStackParamList, "Register">;

export function RegisterScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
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
      navigation.replace("Main");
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
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={8}
            style={styles.backBtn}
            accessibilityLabel="Quay lại"
          >
            <Text style={styles.back}>‹</Text>
          </TouchableOpacity>

          {/* Chào new user: mascot + lời hứa giá trị, minimal options. */}
          <View style={styles.mascot}>
            <ToiletGlyph size={52} />
          </View>
          <Text style={styles.title}>Tạo tài khoản miễn phí 🎉</Text>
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
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={EMAIL_MAX}
                returnKeyType="next"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Mật khẩu</Text>
              <View style={styles.pwWrap}>
                <TextInput
                  style={styles.pwInput}
                  placeholder="Từ 6 ký tự"
                  placeholderTextColor={colors.muted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPw}
                  maxLength={PASSWORD_MAX}
                />
                <TouchableOpacity
                  onPress={() => setShowPw((s) => !s)}
                  hitSlop={8}
                  style={styles.peek}
                >
                  <Text style={styles.peekText}>{showPw ? "Ẩn" : "Hiện"}</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Nhập lại mật khẩu</Text>
              <TextInput
                style={styles.input}
                placeholder="Giống hệt ô trên"
                placeholderTextColor={colors.muted}
                value={confirm}
                onChangeText={setConfirm}
                secureTextEntry={!showPw}
                maxLength={PASSWORD_MAX}
                returnKeyType="go"
                onSubmitEditing={submit}
              />
            </View>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.error}>⚠️ {error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            onPress={submit}
            activeOpacity={0.85}
            style={styles.button}
            disabled={busy}
          >
            <Text style={styles.buttonText}>
              {busy ? "Đang tạo tài khoản..." : "Đăng ký ngay"}
            </Text>
          </TouchableOpacity>

          <Text style={styles.terms}>
            Bấm Đăng ký là bạn đồng ý giúp cộng đồng giữ WC sạch sẽ 💧
          </Text>

          <TouchableOpacity
            onPress={() => navigation.goBack()}
            disabled={busy}
            style={styles.signinWrap}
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
    backgroundColor: "#BFEDEA",
    top: -80,
    right: -70,
  },
  blobMint: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: "#BDEBD8",
    bottom: -60,
    left: -60,
  },
  scroll: { flexGrow: 1, gap: 16, minWidth: 0 },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    shadowColor: "#087F83",
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  back: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 22,
    lineHeight: 26,
    color: colors.primaryDark,
  },
  mascot: {
    width: 84,
    height: 84,
    borderRadius: 30,
    backgroundColor: "#FFFFFF",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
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
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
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
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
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
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  errorBox: {
    backgroundColor: "#FFE1E1",
    borderWidth: 1,
    borderColor: "rgba(255,122,122,0.45)",
    borderRadius: 16,
    padding: 12,
  },
  error: {
    color: "#D64545",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
  button: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 56,
    justifyContent: "center",
    alignSelf: "stretch",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  buttonText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: "#ffffff",
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    fontSize: 16,
    lineHeight: 22,
  },
  terms: {
    color: colors.body,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    textAlign: "center",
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
