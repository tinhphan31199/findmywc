import { StyleSheet, Text, View } from "react-native";
import { useToast } from "../stores/toast";
import { fonts } from "../theme";

// Bong bóng nhỏ hiện giữa màn hình (pointerEvents none để không chặn thao tác).
export function Toast() {
  const message = useToast((s) => s.message);
  if (!message) return null;
  return (
    <View style={styles.overlay} pointerEvents="none">
      <View style={styles.bubble}>
        <Text style={styles.text} numberOfLines={2}>
          {message}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  bubble: {
    maxWidth: "80%",
    backgroundColor: "rgba(23,35,60,0.92)",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  text: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: "#FFFFFF",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
});
