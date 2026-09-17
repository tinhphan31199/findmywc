import { useRef, useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useSession } from "../stores/session";
import { ensureToken } from "../services/session";
import { colors, fonts, spacing } from "../theme";
import { ToiletGlyph } from "../components/icons";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

// 3 bước cho new user: tìm → đánh giá → đóng góp (minimal, swipe được).
const slidesArt = StyleSheet.create({
  star: { fontSize: 72, lineHeight: 88, color: "#E8A100" },
  plus: {
    fontSize: 72,
    lineHeight: 88,
    color: colors.primaryDark,
    fontWeight: "800",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});

const SLIDES = [
  {
    tile: "#DFF6F4",
    art: <ToiletGlyph size={88} />,
    title: "Tìm WC gần bạn\ntrong tích tắc 🚻",
    desc: "Bản đồ toy với bubble phút đi bộ: gần thì xanh, xa dần cam đỏ.",
  },
  {
    tile: "#FFF6E3",
    art: (
      <Text style={slidesArt.star}>★</Text>
    ),
    title: "Biết trước có sạch\nkhông ✨",
    desc: "Đánh giá thật từ cộng đồng: sạch sẽ, miễn phí, có vòi xịt...",
  },
  {
    tile: "#DFF3E7",
    art: <Text style={slidesArt.plus}>＋</Text>,
    title: "Check-in, lên level\nthành Thổ địa 🏆",
    desc: "Chia sẻ WC mới, gom điểm sạch sẽ và giữ streak mỗi ngày!",
  },
];

export function OnboardingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const completeOnboarding = useSession((s) => s.completeOnboarding);
  const [page, setPage] = useState(0);
  const pager = useRef<ScrollView>(null);

  // Xong onboarding -> vào thẳng Home với token ẩn danh,
  // chỉ bắt login khi dùng tính năng cần tài khoản.
  const go = async (to: "Main") => {
    completeOnboarding();
    try {
      await ensureToken();
    } catch {
      // Offline: vẫn vào Home được.
    }
    navigation.replace(to);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    setPage(Math.round(x / width));
  };

  const next = () => {
    if (page >= SLIDES.length - 1) go("Main");
    else pager.current?.scrollTo({ x: (page + 1) * width, animated: true });
  };

  return (
    <View style={styles.root}>
      {/* Pastel blobs nền, cùng họ Splash/auth. */}
      <View style={[styles.blob, styles.blobAqua]} />
      <View style={[styles.blob, styles.blobMint]} />

      <TouchableOpacity
        onPress={() => go("Main")}
        activeOpacity={0.7}
        style={[styles.skipTop, { marginTop: insets.top + spacing.sm }]}
        accessibilityLabel="Bỏ qua giới thiệu"
      >
        <Text style={styles.skip}>Bỏ qua</Text>
      </TouchableOpacity>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        scrollEventThrottle={16}
      >
        {SLIDES.map((s, i) => (
          <View key={i} style={[styles.slide, { width }]}>
            <View style={styles.artZone}>
              <View style={[styles.artTile, { backgroundColor: s.tile }]}>
                {s.art}
              </View>
              <View style={styles.ground} />
            </View>
            <Text style={styles.title}>{s.title}</Text>
            <Text style={styles.desc}>{s.desc}</Text>
          </View>
        ))}
      </ScrollView>

      {/* Dots + CTA thumb-zone: slide cuối mới hiện "Bắt đầu". */}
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
        {/* Dots + bước x/y + CTA thumb-zone (slide cuối CTA khác hẳn). */}
        <View style={styles.dotsRow}>
          <View style={styles.dots}>
            {SLIDES.map((_, i) => (
              <View key={i} style={[styles.dot, i === page && styles.dotOn]} />
            ))}
          </View>
          <Text style={styles.step}>
            {page + 1}/{SLIDES.length}
          </Text>
        </View>
        <TouchableOpacity
          onPress={next}
          activeOpacity={0.85}
          style={[
            styles.button,
            page >= SLIDES.length - 1 && styles.buttonLast,
          ]}
        >
          <Text style={styles.buttonText}>
            {page >= SLIDES.length - 1 ? "Bắt đầu ngay 🚀" : "Tiếp theo"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  blob: { position: "absolute", opacity: 0.5 },
  blobAqua: {
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "#BFEDEA",
    top: -90,
    left: -80,
  },
  blobMint: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#BDEBD8",
    bottom: -70,
    right: -70,
  },
  skipTop: {
    alignSelf: "flex-end",
    marginRight: spacing.xl,
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
    zIndex: 1,
  },
  skip: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
  },
  slide: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 40,
  },
  artZone: { alignItems: "center", marginBottom: 8 },
  artTile: {
    width: 160,
    height: 160,
    borderRadius: 56,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  ground: {
    marginTop: 8,
    width: 104,
    height: 12,
    borderRadius: 6,
    backgroundColor: "rgba(6,95,99,0.15)",
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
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
    maxWidth: 300,
  },
  bottom: { gap: 16, alignItems: "stretch" },
  // Dots to + nhãn bước để user cảm nhận tiến độ 1/3-2/3-3/3.
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    minHeight: 24,
  },
  dots: { flexDirection: "row", gap: 8, alignItems: "center" },
  step: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.muted,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#BFEDEA",
  },
  dotOn: { width: 32, backgroundColor: colors.primary },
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
    fontSize: 14,
    lineHeight: 20,
  },
  // Slide cuối: nút sáng hẳn (accent) để phân biệt "Bắt đầu".
  buttonLast: { backgroundColor: colors.primary },
});
