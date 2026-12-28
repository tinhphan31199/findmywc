import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { colors, fonts, outline, radius, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";

// Phủ lên vùng bản đồ khi MapLibre báo onDidFailLoadingMap (mất mạng,
// style Goong lỗi...). Root box-none để topbar/nút khác vẫn bấm được.
export function MapLoadOverlay({
  onRetry,
  style,
  offline = false,
}: {
  onRetry: () => void;
  style?: StyleProp<ViewStyle>;
  offline?: boolean;
}) {
  return (
    <View pointerEvents="box-none" style={[styles.root, style]}>
      <View style={styles.card}>
        <ArtIcon name="pin" size={34} />
        <Text style={styles.title}>Không tải được bản đồ</Text>
        <Text style={styles.desc}>
          {offline
            ? "Bạn đang ngoại tuyến. Danh sách WC đã lưu vẫn dùng được; bản đồ sẽ tự tải lại khi có mạng."
            : "Kiểm tra kết nối mạng rồi thử lại."}
        </Text>
        <TouchableOpacity
          onPress={onRetry}
          activeOpacity={0.85}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel="Thử lại tải bản đồ"
        >
          <Text style={styles.btnText}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  card: {
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sheet,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl,
    maxWidth: 300,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.ink,
    textAlign: "center",
  },
  desc: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  btn: {
    marginTop: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryDark,
    borderWidth: 2,
    borderColor: outline.white65,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.surface,
  },
});
