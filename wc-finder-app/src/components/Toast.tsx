import { StyleSheet, Text, View } from "react-native";
import { useToast } from "../stores/toast";
import { colors, fonts } from "../theme";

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
    backgroundColor: colors.primaryDeep,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  text: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    textAlign: "center",
  },
});
