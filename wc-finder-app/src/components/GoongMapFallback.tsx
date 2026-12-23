import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, fonts, spacing } from "../theme";

// Hiển thị khi thiếu EXPO_PUBLIC_GOONG_MAPTILES_KEY thay vì để bản đồ trắng.
// Bản production đã bị app.config.js chặn từ lúc build nếu thiếu key; nếu
// vẫn rơi vào đây (key bị xoá/thu hồi) thì user thấy thông báo thân thiện,
// còn dev thấy hướng dẫn cấu hình trong __DEV__.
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
        {__DEV__ ? "Chưa cấu hình bản đồ Goong" : "Bản đồ tạm thời không khả dụng"}
      </Text>
      <Text style={[styles.desc, compact && styles.descCompact]}>
        {__DEV__
          ? "Thêm EXPO_PUBLIC_GOONG_MAPTILES_KEY (Goong Maptiles Key, không phải REST API key) vào file .env, sau đó build lại app native."
          : "Không tải được bản đồ lúc này. Vui lòng thử lại sau."}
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
