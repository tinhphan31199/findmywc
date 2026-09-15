import { useState } from "react";
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { ensureToken } from "../services/session";
import { useSession } from "../stores/session";
import { colors, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Login">;

export function LoginScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const signIn = useSession((s) => s.signIn);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập email và mật khẩu.");
      return;
    }
    setBusy(true);
    try {
      // Backend hiện dùng device token ẩn danh; giữ email làm hồ sơ hiển thị.
      await ensureToken().catch(() => null);
      const name = email
        .split("@")[0]
        .replace(/[._-]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      signIn(name || "Khách", email.trim());
      navigation.replace("Main");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.xl }]}>
      <View style={styles.logo}>
        <Text style={styles.logoGlyph}>📍</Text>
      </View>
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

      <TouchableOpacity
        onPress={() => Alert.alert("Quên mật khẩu", "Tính năng sắp ra mắt.")}
      >
        <Text style={styles.forgot}>Quên mật khẩu?</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={submit}
        activeOpacity={0.85}
        style={styles.button}
        disabled={busy}
      >
        <Text style={styles.buttonText}>
          {busy ? "Đang đăng nhập..." : "Đăng nhập"}
        </Text>
      </TouchableOpacity>

      <Text style={styles.divider}>────────  hoặc  ────────</Text>

      <TouchableOpacity
        onPress={submit}
        activeOpacity={0.85}
        style={styles.google}
        disabled={busy}
      >
        <Text style={styles.googleText}>Tiếp tục với Google</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={submit}>
        <Text style={styles.signup}>
          Chưa có tài khoản? <Text style={styles.signupHot}>Đăng ký</Text>
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
  },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  logoGlyph: { fontSize: 30 },
  title: { fontSize: 22, fontWeight: "800", color: colors.ink },
  desc: { fontSize: 12, color: colors.muted, marginBottom: spacing.lg },
  form: { alignSelf: "stretch", gap: spacing.sm, marginBottom: spacing.sm },
  input: {
    backgroundColor: colors.canvas,
    borderRadius: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 12,
    color: colors.ink,
  },
  forgot: { color: colors.primary, fontSize: 11, marginVertical: spacing.sm },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: spacing.md,
    alignSelf: "stretch",
    alignItems: "center",
  },
  buttonText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
  divider: { color: colors.muted, fontSize: 11, marginVertical: spacing.lg },
  google: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingVertical: spacing.md,
    alignSelf: "stretch",
    alignItems: "center",
  },
  googleText: { color: colors.primary, fontWeight: "700", fontSize: 13 },
  signup: { color: colors.muted, fontSize: 11, marginTop: spacing.lg },
  signupHot: { color: colors.primary, fontWeight: "700" },
});
