import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, spacing } from "../theme";
import { BackButton } from "../components/icons";
import { ArtTile } from "../components/ArtTile";
import {
  PasswordResetFlow,
  PasswordResetSteps,
  usePasswordResetFlow,
} from "../components/PasswordResetFlow";
import { FORGOT_HERO } from "../assets/heroArtSource";
import { useNotiDialog } from "../stores/dialog";

type Props = NativeStackScreenProps<RootStackParamList, "Forgot">;

export function ForgotPasswordScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const flow = usePasswordResetFlow({
    onSuccess: ({ email }) => {
      useNotiDialog.getState().show({
        title: "Đặt lại mật khẩu thành công",
        body: "Mật khẩu mới đã được lưu. Đăng nhập ngay nhé!",
        actions: [
          {
            label: "Đăng nhập",
            onPress: () => navigation.replace("Login", { email }),
          },
        ],
      });
    },
  });

  const goBackStep = () => {
    if (flow.step === "code") {
      flow.backToEmail();
      return;
    }
    navigation.goBack();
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
            {flow.step === "email" ? "Quên mật khẩu?" : "Đặt lại mật khẩu"}
          </Text>
          <Text style={styles.desc}>
            {flow.step === "email"
              ? "Đừng lo! Nhập email để nhận mã xác nhận 6 số."
              : `Mã đã gửi tới ${flow.email.trim()} — nhập mã rồi tạo mật khẩu mới nhé.`}
          </Text>

          <PasswordResetSteps step={flow.step} />

          <PasswordResetFlow
            flow={flow}
            art={{
              send: "forgotEmail",
              sendBusy: "forgotBusyEmail",
              reset: "forgotReset",
              resetBusy: "forgotBusyReset",
            }}
            sendLabel="Gửi mã xác nhận"
            resetLabel="Lưu mật khẩu mới"
            fluid
            backLink={{
              label:
                flow.step === "code"
                  ? "Đổi email khác"
                  : "Quay lại đăng nhập",
              onPress: goBackStep,
            }}
          />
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
});
