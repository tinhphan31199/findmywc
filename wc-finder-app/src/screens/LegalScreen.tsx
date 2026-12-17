import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, spacing } from "../theme";
import { BackButton } from "../components/icons";

type Props = NativeStackScreenProps<RootStackParamList, "Legal">;

// Nội dung pháp lý đặt riêng vì Register (khách chưa đăng nhập) cũng cần
// đọc được — Cài đặt thì yêu cầu đăng nhập.
export const LEGAL_DOCS = {
  terms: {
    title: "Điều khoản sử dụng",
    body: `1. Flushy giúp bạn tìm nhà vệ sinh công cộng gần nhất dựa trên vị trí GPS và dữ liệu cộng đồng đóng góp.\n\n2. Thông tin địa điểm do cộng đồng cung cấp, có thể chưa chính xác tuyệt đối. Hãy kiểm tra thực tế và báo lỗi khi phát hiện sai lệch.\n\n3. Không sử dụng app khi đang lái xe. Nhà phát triển không chịu trách nhiệm với thiệt hại phát sinh từ việc dùng thông tin trong app.`,
  },
  privacy: {
    title: "Chính sách bảo mật",
    body: `1. Vị trí GPS chỉ dùng để tìm WC quanh bạn, không lưu lịch sử di chuyển lên máy chủ.\n\n2. Khi đăng nhập, đánh giá / check-in / ảnh của bạn gắn với tài khoản để đồng bộ giữa các thiết bị.\n\n3. Yêu thích và lịch sử hoạt động lưu trên máy của bạn, tách riêng theo từng tài khoản. Bạn có thể xóa lịch sử bất cứ lúc nào.\n\n4. Bạn có thể xoá tài khoản (kèm đánh giá, ảnh, báo cáo đã gửi) và toàn bộ dữ liệu lưu trên máy bất cứ lúc nào trong Cài đặt.\n\n5. Chúng tôi không bán dữ liệu cá nhân cho bên thứ ba.`,
  },
} as const;

export function LegalScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const doc = LEGAL_DOCS[route.params.doc];

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <BackButton onPress={() => navigation.goBack()} />
      <Text style={styles.title}>{doc.title}</Text>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text style={styles.body} selectable>
            {doc.body}
          </Text>
        </View>
        <Text style={styles.footer}>Flushy 💧 — cập nhật 12/2026</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    marginTop: spacing.lg,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  scroll: { paddingHorizontal: spacing.lg, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
    padding: spacing.lg,
  },
  body: {
    fontSize: 14,
    lineHeight: 22,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  footer: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
    textAlign: "center",
  },
});
