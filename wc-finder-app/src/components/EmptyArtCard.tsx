import { useMemo } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { PillButton } from "./ui";
import type { ArtIconName } from "../assets/iconArtSource";
import { colors, fonts, radius, shadow, spacing } from "../theme";

// Khung "truyen tranh" bo tron cho trang thai trong: anh nen 9:16 phu kin
// stage, phan chu nam tren vung troi trong phia tren, khu pho o day.
// Shadow dat o card cha (khong overflow hidden) de khong cat elevation
// Android; chi stage con bo goc + clip anh.
export function EmptyArtCard({
  artUri,
  title,
  desc,
  ctaTitle,
  ctaIcon,
  onPressCta,
  tip,
}: {
  artUri: string;
  title: string;
  desc: string;
  ctaTitle: string;
  ctaIcon?: ArtIconName;
  onPressCta: () => void;
  tip?: string;
}) {
  // Chi truyen uri cho RN Image: kem width/height trong source thi Image tu
  // ep kich thuoc theo dp de len style absoluteFill -> anh bi zoom.
  const source = useMemo(() => ({ uri: artUri }), [artUri]);

  return (
    <View style={styles.emptyCard}>
      <View style={styles.emptyStage}>
        <Image
          source={source}
          style={styles.emptyBg}
          resizeMode="cover"
          accessible={false}
        />
        <View style={styles.emptyContent}>
          <Text style={styles.emptyTitle}>{title}</Text>
          <Text style={styles.emptyDesc}>{desc}</Text>
          <PillButton
            title={ctaTitle}
            icon={ctaIcon}
            onPress={onPressCta}
            style={styles.ctaStretch}
          />
          {tip ? <Text style={styles.tip}>{tip}</Text> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyCard: {
    flex: 1,
    marginHorizontal: spacing.md,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    padding: 3,
    borderRadius: radius.sheet + 3,
    backgroundColor: colors.surface,
    ...shadow.pop,
  },
  emptyStage: {
    flex: 1,
    borderRadius: radius.sheet,
    overflow: "hidden",
    backgroundColor: colors.canvas,
  },
  emptyBg: { ...StyleSheet.absoluteFillObject },
  emptyContent: {
    flex: 1,
    alignItems: "center",
    paddingTop: 80,
    paddingHorizontal: spacing.xl,
    minWidth: 0,
  },
  emptyTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  emptyDesc: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    color: colors.body,
    textAlign: "center",
    fontFamily: fonts.regular,
  },
  ctaStretch: { alignSelf: "stretch", marginTop: 18 },
  tip: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 16,
    color: colors.body,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
