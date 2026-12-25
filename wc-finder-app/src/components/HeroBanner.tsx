import { Image, StyleProp, StyleSheet, View, ViewStyle, type ImageSourcePropType } from "react-native";
import { colors, radius, shadow } from "../theme";

// Banner minh hoa 16:9 bo tròn viền trắng (cùng khung "truyện tranh" với
// EmptyArtCard). Shadow đặt ở card cha, clip ảnh ở stage con.
export function HeroBanner({
  source,
  height = 152,
  style,
}: {
  source: ImageSourcePropType;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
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
  img: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
});
