import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, spacing } from "../theme";
import { BackButton } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { HeroBanner } from "../components/HeroBanner";
import { LEGAL_HERO } from "../assets/heroArtSource";

type Props = NativeStackScreenProps<RootStackParamList, "Legal">;

// Nội dung pháp lý đặt riêng vì Register (khách chưa đăng nhập) cũng cần
// đọc được — Cài đặt thì yêu cầu đăng nhập.
export const LEGAL_DOCS = {
  terms: {
    title: "Điều khoản sử dụng",
    body: `1. Flushy giúp bạn tìm nhà vệ sinh công cộng gần nhất dựa trên vị trí GPS và dữ liệu cộng đồng đóng góp.\n\n2. Thông tin địa điểm do cộng đồng cung cấp, có thể chưa chính xác tuyệt đối. Hãy kiểm tra thực tế và báo lỗi khi phát hiện sai lệch.\n\n3. Không sử dụng app khi đang lái xe. Nhà phát triển không chịu trách nhiệm với thiệt hại phát sinh từ việc dùng thông tin trong app.\n\n4. Nội dung do người dùng gửi (đánh giá, ảnh, địa điểm mới) phải hợp lệ, không xúc phạm, không quảng cáo sai sự thật. Chúng tôi có quyền ẩn hoặc xoá nội dung vi phạm mà không cần báo trước.\n\n5. Ứng dụng hiển thị quảng cáo từ bên thứ ba (Google AdMob). Quảng cáo giúp duy trì dịch vụ miễn phí.\n\n6. Mọi thắc mắc, báo cáo nội dung xấu hoặc yêu cầu hỗ trợ: hotro@wc-finder.app.`,
  },
  privacy: {
    title: "Chính sách bảo mật",
    body: `1. Vị trí GPS chỉ dùng để tìm WC quanh bạn, không lưu lịch sử di chuyển lên máy chủ.\n\n2. Khi đăng nhập, đánh giá / check-in / ảnh của bạn gắn với tài khoản để đồng bộ giữa các thiết bị.\n\n3. Yêu thích và lịch sử hoạt động lưu trên máy của bạn, tách riêng theo từng tài khoản. Bạn có thể xóa lịch sử bất cứ lúc nào.\n\n4. Bạn có thể xoá tài khoản (kèm đánh giá, ảnh, báo cáo đã gửi) và toàn bộ dữ liệu lưu trên máy bất cứ lúc nào trong Cài đặt.\n\n5. Ứng dụng hiển thị quảng cáo qua Google AdMob. AdMob có thể dùng mã quảng cáo (advertising ID) của thiết bị để hiển thị quảng cáo phù hợp hơn; bạn có thể đặt lại hoặc xoá mã này trong phần Cài đặt quảng cáo của Google trên thiết bị. Chúng tôi không chia sẻ thêm dữ liệu cá nhân nào cho bên quảng cáo.\n\n6. Chúng tôi không bán dữ liệu cá nhân cho bên thứ ba. Yêu cầu về dữ liệu cá nhân: hotro@wc-finder.app.`,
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
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <View style={styles.titleRow}>
        <ArtIcon
          name={route.params.doc === "privacy" ? "shield" : "document"}
          size={34}
        />
        <Text style={styles.title}>{doc.title}</Text>
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <HeroBanner source={LEGAL_HERO.source} height={148} />
        <View style={styles.card}>
          <Text style={styles.body} selectable>
            {doc.body}
          </Text>
        </View>
        <Text style={styles.footer}>Flushy — cập nhật 12/2026</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: { paddingHorizontal: spacing.lg },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  title: {
    flex: 1,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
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
