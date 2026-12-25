import { memo } from "react";
import { Image, StyleSheet, View, type ImageSourcePropType } from "react-native";
import { CARD_BG_RATIO } from "../assets/cardBgSource";

// Nen minh hoa mo phia phai card (asset da blur + fade dan ve trai), dat
// duoi noi dung trong khung clip bo goc cua card.
export const CardBg = memo(function CardBg({ source, dim }: { source: ImageSourcePropType; dim?: boolean }) {
  return (
    <View pointerEvents="none" style={styles.clip}>
      <Image
        source={source}
        style={[styles.img, dim && styles.dim]}
        resizeMode="contain"
        accessible={false}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFillObject, borderRadius: 19, overflow: "hidden" },
  // Clear intrinsic width so the card height determines the artwork size.
  img: { position: "absolute", top: 0, bottom: 0, right: 0, width: undefined, height: "100%", aspectRatio: CARD_BG_RATIO },
  dim: { opacity: 0.55 },
});
