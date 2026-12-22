import { useEffect, useState } from "react";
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
import { healthCheck } from "../services/api";
import { ensureToken } from "../services/session";
import { useSession } from "../stores/session";
import { colors, fonts, outline, scrim, spacing } from "../theme";
import { ArtIcon } from "../components/ArtIcon";
import { ArtTile } from "../components/ArtTile";
import { AUTH_HERO } from "../assets/heroArtSource";

type Props = NativeStackScreenProps<RootStackParamList, "Splash">;

export function SplashScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const loaded = useSession((s) => s.loaded);
  const load = useSession((s) => s.load);
  const hasOnboarded = useSession((s) => s.hasOnboarded);
  const completeOnboarding = useSession((s) => s.completeOnboarding);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    load();
  }, [load]);

  // Đã hoàn tất giới thiệu ở lần mở trước ("Bắt đầu ngay"/"Bỏ qua"/login):
  // vào thẳng Main, không hiện lại Splash + 3 slide onboarding.
  useEffect(() => {
    if (!loaded || !hasOnboarded) return;
    navigation.replace("Main");
  }, [loaded, hasOnboarded, navigation]);

  useEffect(() => {
    let alive = true;
    healthCheck()
      .then(() => alive && setApiOk(true))
      .catch(() => alive && setApiOk(false));
    return () => {
      alive = false;
    };
  }, []);

  // Bấm bắt đầu -> qua Onboarding 3 bước (không skip như trước),
  // xong mới vào Home + tự tạo token ẩn danh để mọi API sau đó có Bearer.
  const start = () => {
    if (starting) return;
    setStarting(true);
    // Tạo token ẩn danh chạy nền — không chặn thời gian chuyển màn.
    void ensureToken().catch(() => {
      // Offline / BE chưa chạy: vẫn vào Home xem được cache + empty-state.
    });
    navigation.replace("Onboarding");
  };

  const goLogin = () => {
    completeOnboarding();
    navigation.replace("Login");
  };

  return (
    <View style={styles.root}>
      {/* Pastel blobs nền: không khí theme park, không phụ thuộc ảnh. */}
      <View style={[styles.blob, styles.blobAqua]} />
      <View style={[styles.blob, styles.blobMint]} />
      <View style={[styles.blob, styles.blobSky]} />
      <View style={[styles.blob, styles.blobPeach]} />

      {/* Mascot + chip đồ chơi bay quanh (floating markers). */}
      <View
        style={[
          styles.hero,
          {
            paddingTop: insets.top + 64,
            paddingLeft: spacing.xl + insets.left,
            paddingRight: spacing.xl + insets.right,
          },
        ]}
      >
        <View style={styles.mascotZone}>
          <View style={[styles.chip, styles.chipLeft]}>
            <ArtIcon name="home" size={34} />
          </View>
          <View style={[styles.chip, styles.chipRight]}>
            <ArtIcon name="heart" size={34} />
          </View>
          <Text style={[styles.spark, styles.sparkA]}>✦</Text>
          <Text style={[styles.spark, styles.sparkB]}>✦</Text>
          <ArtTile artUri={AUTH_HERO.uri} size={96} radius={32} />
          <View style={styles.ground} />
        </View>
        <Text style={styles.name}>Flushy</Text>
        <Text style={styles.tagline}>
          Hết lo chuyện nhỏ —{"\n"}tìm WC sạch gần bạn trong tích tắc 🚻
        </Text>
        <View style={styles.pills}>
          <View style={styles.pill}>
            <ArtIcon name="check" size={18} />
            <Text style={styles.pillText}>Sạch sẽ</Text>
          </View>
          <View style={styles.pill}>
            <ArtIcon name="heart" size={18} />
            <Text style={styles.pillText}>Miễn phí</Text>
          </View>
          <View style={styles.pill}>
            <ArtIcon name="pin" size={18} />
            <Text style={styles.pillText}>Gần bạn</Text>
          </View>
        </View>
      </View>

      {/* CTA thumb-zone: một nút chính + link phụ + trạng thái máy chủ. */}
      <View
        style={[
          styles.bottom,
          {
            paddingBottom: Math.max(insets.bottom, spacing.xl),
            paddingLeft: spacing.xl + insets.left,
            paddingRight: spacing.xl + insets.right,
          },
        ]}
      >
        <TouchableOpacity
          onPress={start}
          activeOpacity={0.85}
          style={styles.button}
          disabled={!loaded || starting}
        >
          {loaded && !starting ? (
            <>
              <View style={styles.btnChip}>
                <ArtIcon name="compass" size={22} />
              </View>
              <Text style={styles.buttonText}>Bắt đầu tìm WC</Text>
            </>
          ) : (
            <ActivityIndicator color={colors.surface} />
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={goLogin}
          activeOpacity={0.7}
          disabled={!loaded || starting}
        >
          <Text style={styles.loginLink}>Tôi đã có tài khoản</Text>
        </TouchableOpacity>
        {apiOk !== null && (
          <View style={[styles.apiPill, apiOk ? styles.apiOk : styles.apiDown]}>
            <Text style={[styles.apiText, apiOk ? styles.apiOkText : styles.apiDownText]}>
              {apiOk ? "● Máy chủ sẵn sàng" : "○ Không kết nối được máy chủ"}
            </Text>
          </View>
        )}
        {apiOk === false && (
          <Text style={styles.apiDownHint}>
            Vẫn vào được — xem cache và WC đã lưu.
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
    // Không overflow hidden ở root: Android sẽ cắt bóng elevation
    // của nút/mascot; blobs tràn màn hình vốn đã bị cắt ở biên.
  },
  // Blobs pastel trang trí: tròn tuyệt đối, opacity thấp, không gradient.
  blob: { position: "absolute", opacity: 0.55 },
  blobAqua: {
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: colors.aqua,
    top: -90,
    right: -80,
  },
  blobMint: {
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: colors.mint,
    bottom: -70,
    left: -70,
  },
  blobSky: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.sky,
    opacity: 0.35,
    top: "38%",
    left: -40,
  },
  blobPeach: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: colors.peach,
    opacity: 0.5,
    top: "30%",
    right: -50,
  },
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    minWidth: 0,
  },
  // Sân khấu mascot gọn để headline + CTA lên trước (mascot to lấn
  // hết nửa màn trên các máy nhỏ).
  mascotZone: {
    width: 280,
    height: 180,
    alignItems: "center",
    justifyContent: "flex-end",
    marginBottom: 8,
  },
  ground: {
    marginTop: 8,
    width: 96,
    height: 12,
    borderRadius: 6,
    backgroundColor: scrim.deep15,
  },
  // Chip đồ chơi bay hai bên mascot (cùng họ marker).
  chip: {
    position: "absolute",
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  chipLeft: { backgroundColor: colors.peach, left: 8, top: 40 },
  chipRight: { backgroundColor: colors.skySoft, right: 8, top: 64 },
  spark: {
    position: "absolute",
    color: colors.starDeep,
    fontSize: 20,
  },
  sparkA: { left: 64, top: 16 },
  sparkB: { right: 72, top: 24, fontSize: 14 },
  // Tên brand: ngoại lệ display 28 cho Splash (ngoài thang 12/14/18/22).
  name: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  tagline: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
    maxWidth: 280,
  },
  pills: { flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  bottom: { gap: 12, alignItems: "stretch" },
  button: {
    flexDirection: "row",
    gap: spacing.sm,
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 56,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: outline.white65,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  btnChip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: colors.surface,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    fontSize: 14,
    lineHeight: 20,
  },
  loginLink: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    textAlign: "center",
    paddingVertical: 12,
    minHeight: 44,
  },
  apiPill: {
    alignSelf: "center",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  apiOk: { backgroundColor: colors.mintBg, borderColor: "rgba(31,191,143,0.35)" },
  apiDown: { backgroundColor: colors.roseBg, borderColor: outline.danger40 },
  apiText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.semiBold },
  apiDownHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  apiOkText: { color: colors.okDark },
  apiDownText: { color: colors.error },
});
