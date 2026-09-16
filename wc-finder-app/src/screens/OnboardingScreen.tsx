import {
  ImageBackground,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useSession } from "../stores/session";
import { colors, fonts, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

export function OnboardingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const completeOnboarding = useSession((s) => s.completeOnboarding);

  const go = (to: "Login" | "Main") => {
    completeOnboarding();
    navigation.replace(to);
  };

  return (
    <ImageBackground
      source={require("../../assets/onboarding.png")}
      style={styles.root}
      resizeMode="cover"
    >
      {/* Art full màn hình; khối nội dung đẩy lên cao, căn giữa */}
      <View style={styles.spacer} />
      <View
        style={[
          styles.content,
          {
            paddingBottom: Math.max(insets.bottom, 24) + 50,
            paddingLeft: spacing.xl + insets.left,
            paddingRight: spacing.xl + insets.right,
          },
        ]}
      >
        <Text style={styles.title}>{"Tìm WC gần bạn chỉ với vài chạm"}</Text>
        <Text style={styles.desc}>
          {"Khám phá địa điểm sạch sẽ,an toàn và được cộng đồng đánh giá."}
        </Text>
      </View>
      <View
        style={[
          styles.content,
          {
            paddingBottom: Math.max(insets.bottom, 24),
            paddingLeft: spacing.xl + insets.left,
            paddingRight: spacing.xl + insets.right,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => go("Login")}
          activeOpacity={0.85}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Tiếp tục</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => go("Login")} activeOpacity={0.7}>
          <Text style={styles.skip}>Bỏ qua</Text>
        </TouchableOpacity>
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  spacer: { flex: 1 },
  content: {
    alignItems: "stretch",
    gap: spacing.md,
    minWidth: 0,
  },
  title: {
    fontSize: 28,
    fontWeight: "700", fontFamily: fonts.bold,
    color: colors.ink,
    textAlign: "center",
    lineHeight: 36,
  },
  desc: {
    fontSize: 20,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 27,
  },
  dots: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    alignSelf: "center",
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 42,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  skip: { color: colors.primary, fontSize: 12, textAlign: "center" },
});
