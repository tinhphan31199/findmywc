import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, fonts, spacing } from "../theme";

// Hiển thị khi thiếu EXPO_PUBLIC_GOONG_MAPTILES_KEY thay vì để bản đồ trắng.
export function GoongMapFallback({
  style,
  compact = false,
}: {
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  return (
    <View style={[styles.root, compact && styles.rootCompact, style]}>
      <Text style={[styles.title, compact && styles.titleCompact]}>
        Chưa cấu hình bản đồ Goong
      </Text>
      <Text style={[styles.desc, compact && styles.descCompact]}>
        Thêm EXPO_PUBLIC_GOONG_MAPTILES_KEY (Goong Maptiles Key, không phải REST
        API key) vào file .env, sau đó build lại app native.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.mapBg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  rootCompact: {
    paddingHorizontal: spacing.lg,
    gap: 6,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.ink,
    textAlign: "center",
  },
  titleCompact: {
    fontSize: 14,
    lineHeight: 20,
  },
  desc: {
    maxWidth: 300,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  descCompact: {
    fontSize: 12,
    lineHeight: 17,
  },
});
