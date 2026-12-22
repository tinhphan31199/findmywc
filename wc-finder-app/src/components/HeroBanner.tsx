import { useMemo } from "react";
import { Image, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { colors, radius, shadow } from "../theme";

// Banner minh hoa 16:9 bo tròn viền trắng (cùng khung "truyện tranh" với
// EmptyArtCard). Shadow đặt ở card cha, clip ảnh ở stage con.
export function HeroBanner({
  artUri,
  height = 152,
  style,
}: {
  artUri: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  // Chi truyen uri cho RN Image (khong kem width/height) de khong bi zoom.
  const source = useMemo(() => ({ uri: artUri }), [artUri]);
  return (
    <View style={[styles.card, style]}>
      <View style={[styles.stage, { height }]}>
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
  card: {
    padding: 3,
    borderRadius: 24,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  stage: {
    borderRadius: 21,
    overflow: "hidden",
    backgroundColor: colors.canvas,
  },
  img: { ...StyleSheet.absoluteFillObject },
});
