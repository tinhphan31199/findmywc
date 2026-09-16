import { useState } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Help">;

const FAQS: { q: string; a: string }[] = [
  {
    q: "Tìm nhà vệ sinh gần tôi thế nào?",
    a: "Mở tab Trang chủ, bản đồ sẽ định vị GPS và liệt kê WC quanh bạn. Bấm vào pin hoặc thẻ địa điểm để xem chi tiết, bấm Chỉ đường để đi tới đó.",
  },
  {
    q: "Cách lọc WC miễn phí / đang mở?",
    a: "Trên bản đồ, bấm các chip nhanh Miễn phí, Đang mở, Gần nhất hoặc nút Lọc để mở bộ lọc đầy đủ (bán kính, xe lăn, khu vực tỉnh/phường).",
  },
  {
    q: "Check-in toilet mới ra sao?",
    a: "Bấm nút + Check-in giữa thanh điều hướng: chụp ảnh toilet, nhập tên + địa chỉ + tiện ích rồi bấm Lưu. Vị trí được lấy theo GPS của bạn lúc đó.",
  },
  {
    q: "Vì sao app báo chưa có vị trí?",
    a: "Hãy bật GPS, cấp quyền vị trí cho app và ra chỗ thoáng. Nếu vẫn không được, bạn có thể kéo bản đồ tới khu vực cần tìm hoặc dùng nút tìm theo địa chỉ (⌖).",
  },
  {
    q: "Ảnh tải lên bị lỗi?",
    a: "Máy chủ chỉ nhận ảnh JPG/PNG/WEBP dưới 5MB. Ảnh HEIC của iPhone sẽ bị từ chối — hãy chụp ảnh mới thay vì chọn ảnh cũ. Cần mạng ổn định khi tải.",
  },
  {
    q: "Dữ liệu của tôi có theo tài khoản không?",
    a: "Có. Đăng nhập để đánh giá, check-in, yêu thích, lịch sử và thống kê gắn với tài khoản của bạn và dùng được trên mọi thiết bị. Khách chưa login dùng kho riêng trên máy.",
  },
];

const SUPPORT_EMAIL = "hotro@wc-finder.app";

// Màn Trợ giúp & hỗ trợ: FAQ + liên hệ + phiên bản.
export function HelpScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<number | null>(0);

  const contact = () => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Hỗ trợ WC Finder")}`;
    Linking.openURL(url).catch(() =>
      Alert.alert("Liên hệ", `Gửi email về ${SUPPORT_EMAIL}`),
    );
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Trợ giúp & hỗ trợ</Text>
        <View style={styles.back} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: spacing.xl + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.section}>Câu hỏi thường gặp</Text>
        {FAQS.map((f, i) => {
          const isOpen = open === i;
          return (
            <View key={f.q} style={styles.faq}>
              <TouchableOpacity
                onPress={() => setOpen(isOpen ? null : i)}
                activeOpacity={0.7}
                style={styles.faqHead}
              >
                <Text style={styles.faqQ} numberOfLines={2}>
                  {f.q}
                </Text>
                <Text style={styles.faqToggle}>{isOpen ? "−" : "+"}</Text>
              </TouchableOpacity>
              {isOpen ? <Text style={styles.faqA}>{f.a}</Text> : null}
            </View>
          );
        })}

        <Text style={styles.section}>Liên hệ</Text>
        <TouchableOpacity onPress={contact} activeOpacity={0.7} style={styles.item}>
          <Text style={styles.itemLabel}>✉  {SUPPORT_EMAIL}</Text>
          <Text style={styles.chev}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() =>
            Alert.alert(
              "Báo lỗi toilet",
              "Mở chi tiết toilet đó, kéo xuống phần đánh giá/báo cáo để gửi thông tin sai lệch.",
            )
          }
          activeOpacity={0.7}
          style={styles.item}
        >
          <Text style={styles.itemLabel}>⚑  Báo thông tin toilet sai</Text>
          <Text style={styles.chev}>›</Text>
        </TouchableOpacity>

        <Text style={styles.version}>WC Finder · phiên bản 0.1.0</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  back: { fontSize: 24, color: colors.ink, width: 18, textAlign: "center" },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    textAlign: "center",
  },
  body: { paddingHorizontal: 18, paddingTop: 8, gap: 10 },
  section: {
    fontSize: 15,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    marginTop: spacing.sm,
  },
  faq: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  faqHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
  },
  faqQ: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  faqToggle: { fontSize: 16, color: colors.primary, width: 16, textAlign: "center" },
  faqA: {
    fontSize: 12,
    color: colors.body,
    fontFamily: fonts.regular,
    lineHeight: 18,
    paddingBottom: 12,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  itemLabel: { flex: 1, fontSize: 13, color: colors.ink, fontFamily: fonts.medium },
  chev: { fontSize: 16, color: colors.muted },
  version: {
    fontSize: 11,
    color: colors.muted,
    textAlign: "center",
    marginTop: spacing.lg,
    fontFamily: fonts.regular,
  },
});
