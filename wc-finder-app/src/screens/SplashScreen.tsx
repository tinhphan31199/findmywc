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
import { colors, fonts, spacing } from "../theme";
import { CartGlyph, StoreGlyph, ToiletGlyph } from "../components/icons";

type Props = NativeStackScreenProps<RootStackParamList, "Splash">;

export function SplashScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const loaded = useSession((s) => s.loaded);
  const load = useSession((s) => s.load);
  const completeOnboarding = useSession((s) => s.completeOnboarding);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let alive = true;
    healthCheck()
      .then(() => alive && setApiOk(true))
      .catch(() => alive && setApiOk(false));
    return () => {
      alive = false;
    };
  }, []);

  // Bấm bắt đầu -> vào thẳng Home, tự tạo token ẩn danh để mọi API
  // sau đó đều có Bearer gắn sẵn. Không chặn ở Login nữa.
  const start = async () => {
    if (starting) return;
    setStarting(true);
    completeOnboarding();
    try {
      await ensureToken();
    } catch {
      // Offline / BE chưa chạy: vẫn vào Home xem được cache + empty-state.
    } finally {
      setStarting(false);
      navigation.replace("Main");
    }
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
            <StoreGlyph size={28} />
          </View>
          <View style={[styles.chip, styles.chipRight]}>
            <CartGlyph size={28} />
          </View>
          <Text style={[styles.spark, styles.sparkA]}>✦</Text>
          <Text style={[styles.spark, styles.sparkB]}>✦</Text>
          <View style={styles.mascot}>
            <View style={styles.mascotCap} />
            <ToiletGlyph size={88} />
          </View>
          <View style={styles.ground} />
        </View>
        <Text style={styles.name}>Flushy</Text>
        <Text style={styles.tagline}>
          Hết lo chuyện nhỏ —{"\n"}tìm WC sạch gần bạn trong tích tắc 🚻
        </Text>
        <View style={styles.pills}>
          <View style={styles.pill}>
            <Text style={styles.pillText}>✨ Sạch sẽ</Text>
          </View>
          <View style={styles.pill}>
            <Text style={styles.pillText}>💧 Miễn phí</Text>
          </View>
          <View style={styles.pill}>
            <Text style={styles.pillText}>📍 Gần bạn</Text>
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
            <Text style={styles.buttonText}>Bắt đầu tìm WC</Text>
          ) : (
            <ActivityIndicator color="#ffffff" />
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
    backgroundColor: "#BFEDEA",
    top: -90,
    right: -80,
  },
  blobMint: {
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: "#BDEBD8",
    bottom: -70,
    left: -70,
  },
  blobSky: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#9DDCF2",
    opacity: 0.35,
    top: "38%",
    left: -40,
  },
  blobPeach: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: "#FFE3C2",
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
  // Sân khấu mascot: tile đồ chơi 128 + chip bay + tia lấp lánh.
  mascotZone: {
    width: 280,
    height: 220,
    alignItems: "center",
    justifyContent: "flex-end",
    marginBottom: 8,
  },
  mascot: {
    width: 128,
    height: 128,
    borderRadius: 44,
    backgroundColor: "#FFFFFF",
    borderWidth: 4,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  mascotCap: {
    position: "absolute",
    top: -8,
    width: 56,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  ground: {
    marginTop: 8,
    width: 96,
    height: 12,
    borderRadius: 6,
    backgroundColor: "rgba(6,95,99,0.15)",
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
    borderColor: "#FFFFFF",
    shadowColor: "#087F83",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  chipLeft: { backgroundColor: "#FFE3C2", left: 8, top: 40 },
  chipRight: { backgroundColor: "#DBF1FD", right: 8, top: 64 },
  spark: {
    position: "absolute",
    color: "#E8A100",
    fontSize: 20,
  },
  sparkA: { left: 64, top: 16 },
  sparkB: { right: 72, top: 24, fontSize: 14 },
  name: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  tagline: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
    maxWidth: 280,
  },
  pills: { flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" },
  pill: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 56,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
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
  apiOk: { backgroundColor: "#DFF3E7", borderColor: "rgba(31,191,143,0.35)" },
  apiDown: { backgroundColor: "#FFE1E1", borderColor: "rgba(255,122,122,0.4)" },
  apiText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.semiBold },
  apiOkText: { color: "#0E7A55" },
  apiDownText: { color: "#D64545" },
});
