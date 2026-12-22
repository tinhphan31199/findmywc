import { useMemo } from "react";
import { Image, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { colors, shadow } from "../theme";

// Khung ảnh vuông bo tròn viền trắng (cùng họ khung "truyện tranh" của app)
// cho mascot/illustration: rim trắng 4dp bo ngoài, stage con bo trong + clip
// ảnh; shadow đặt ở khung ngoài để không bị cắt trên Android.
export function ArtTile({
  artUri,
  size = 88,
  radius = 28,
  style,
}: {
  artUri: string;
  size?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  // Chi truyen uri cho RN Image (khong kem width/height) de khong bi zoom.
  const source = useMemo(() => ({ uri: artUri }), [artUri]);
  const rim = 4;
  return (
    <View
      style={[
        styles.tile,
        {
          width: size + rim * 2,
          height: size + rim * 2,
          borderRadius: radius + rim,
        },
        style,
      ]}
    >
      <View style={[styles.stage, { borderRadius: radius }]}>
        <Image
          source={source}
          style={styles.img}
          resizeMode="cover"
          accessible={false}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    padding: 4,
    backgroundColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  stage: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: colors.canvas,
  },
  img: { ...StyleSheet.absoluteFillObject },
});
