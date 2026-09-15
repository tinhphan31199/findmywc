import { useEffect } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useSession } from "../stores/session";
import { colors, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Splash">;

export function SplashScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const loaded = useSession((s) => s.loaded);
  const hasOnboarded = useSession((s) => s.hasOnboarded);
  const signedIn = useSession((s) => s.signedIn);
  const load = useSession((s) => s.load);

  useEffect(() => {
    load();
  }, [load]);

  const start = () => {
    if (!hasOnboarded) navigation.replace("Onboarding");
    else if (!signedIn) navigation.replace("Login");
    else navigation.replace("Main");
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Text style={styles.logoGlyph}>📍</Text>
        </View>
        <Text style={styles.name}>WC Finder</Text>
        <Text style={styles.tagline}>
          Tìm nhà vệ sinh công cộng nhanh chóng và tiện lợi
        </Text>
        <TouchableOpacity
          onPress={start}
          activeOpacity={0.85}
          style={styles.button}
          disabled={!loaded}
        >
          {loaded ? (
            <Text style={styles.buttonText}>Bắt đầu</Text>
          ) : (
            <ActivityIndicator color="#ffffff" />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  brand: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  logoGlyph: { fontSize: 34 },
  name: { fontSize: 28, fontWeight: "800", color: colors.ink },
  tagline: {
    fontSize: 12,
    color: colors.muted,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl * 2,
    minWidth: 200,
    alignItems: "center",
  },
  buttonText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
});
