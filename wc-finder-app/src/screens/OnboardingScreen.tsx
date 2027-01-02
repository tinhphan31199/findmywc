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
import { colors, fonts, scrim, spacing } from "../theme";
import { ArtButton } from "../components/ArtButton";
import { ArtTile } from "../components/ArtTile";
import { ONBOARD_ART_1, ONBOARD_ART_2, ONBOARD_ART_3 } from "../assets/slideArtSource";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

const SLIDES = [
  {
    source: ONBOARD_ART_1.source,
    title: "Tìm WC gần bạn\ntrong tích tắc",
    desc: "Bản đồ trực quan kèm thời gian đi bộ: gần thì xanh, xa dần cam đỏ.",
  },
  {
    source: ONBOARD_ART_2.source,
    title: "Biết trước có sạch\nkhông",
    desc: "Đánh giá thật từ cộng đồng: sạch sẽ, miễn phí, có vòi xịt...",
  },
  {
    source: ONBOARD_ART_3.source,
    title: "Check-in, lên level\nthành Thổ địa",
    desc: "Chia sẻ WC mới, gom điểm sạch sẽ và đóng góp cho cộng đồng.",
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
  const go = (to: "Main") => {
    completeOnboarding();
    // Token ẩn danh tạo nền, không chặn điều hướng vào Home.
    void ensureToken().catch(() => {
      // Offline: vẫn vào Home được.
    });
    navigation.replace(to);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.max(0, Math.min(SLIDES.length - 1, Math.round(x / width)));
    setPage(idx);
  };

  const goTo = (idx: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, idx));
    setPage(clamped);
    pager.current?.scrollTo({ x: clamped * width, animated: true });
  };

  const next = () => {
    if (page >= SLIDES.length - 1) go("Main");
    else goTo(page + 1);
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
        accessibilityRole="button"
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
              <ArtTile source={s.source} size={160} radius={52} />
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
              <TouchableOpacity
                key={i}
                onPress={() => goTo(i)}
                style={styles.dotHit}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Bước ${i + 1} trên ${SLIDES.length}`}
                accessibilityState={{ selected: i === page }}
              >
                <View style={[styles.dot, i === page && styles.dotOn]} />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.step}>
            {page + 1}/{SLIDES.length}
          </Text>
        </View>
        <ArtButton
          art={page >= SLIDES.length - 1 ? "onboardStart" : "onboardNext"}
          onPress={next}
          accessibilityLabel={
            page >= SLIDES.length - 1 ? "Bắt đầu ngay" : "Tiếp theo"
          }
          fluid
        />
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
    backgroundColor: colors.aqua,
    top: -90,
    left: -80,
  },
  blobMint: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.mint,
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
  ground: {
    marginTop: 8,
    width: 104,
    height: 12,
    borderRadius: 6,
    backgroundColor: scrim.deep15,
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
    minHeight: 44,
  },
  dots: { flexDirection: "row", alignItems: "center" },
  dotHit: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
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
    backgroundColor: colors.aqua,
  },
  dotOn: { width: 32, backgroundColor: colors.primary },
});
