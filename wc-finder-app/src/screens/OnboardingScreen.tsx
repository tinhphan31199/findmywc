import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useSession } from "../stores/session";
import { colors, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

export function OnboardingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const completeOnboarding = useSession((s) => s.completeOnboarding);

  const go = (to: "Login" | "Main") => {
    completeOnboarding();
    navigation.replace(to);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.illustration}>
        <Text style={styles.illustrationGlyph}>🗺️</Text>
      </View>
      <View style={styles.content}>
        <Text style={styles.title}>Tìm WC gần bạn chỉ với vài chạm</Text>
        <Text style={styles.desc}>
          Khám phá địa điểm sạch sẽ, an toàn và được cộng đồng đánh giá.
        </Text>
        <View style={styles.dots}>
          <View style={[styles.dot, styles.dotOn]} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
        <TouchableOpacity
          onPress={() => go("Login")}
          activeOpacity={0.85}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Tiếp tục</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => go("Login")}>
          <Text style={styles.skip}>Bỏ qua</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  illustration: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  illustrationGlyph: { fontSize: 96 },
  content: {
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.ink,
    textAlign: "center",
  },
  desc: { fontSize: 12, color: colors.muted, textAlign: "center" },
  dots: { flexDirection: "row", gap: 6, marginVertical: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.line },
  dotOn: { backgroundColor: colors.primary, width: 20 },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: spacing.md,
    alignItems: "center",
    alignSelf: "stretch",
    marginTop: spacing.sm,
  },
  buttonText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
  skip: { color: colors.primary, fontSize: 11, marginTop: spacing.xs },
});
