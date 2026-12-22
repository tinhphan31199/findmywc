import { Image, StyleSheet, View } from "react-native";
import { CARD_BG_RATIO } from "../assets/cardBgSource";

// Nen minh hoa mo phia phai card (asset da blur + fade dan ve trai), dat
// duoi noi dung trong khung clip bo goc cua card.
export function CardBg({ uri, dim }: { uri: string; dim?: boolean }) {
  return (
    <View pointerEvents="none" style={styles.clip}>
      <Image
        source={{ uri }}
        style={[styles.img, dim && styles.dim]}
        resizeMode="contain"
        accessible={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFillObject, borderRadius: 19, overflow: "hidden" },
  img: { position: "absolute", top: 0, bottom: 0, right: 0, aspectRatio: CARD_BG_RATIO },
  dim: { opacity: 0.55 },
});
