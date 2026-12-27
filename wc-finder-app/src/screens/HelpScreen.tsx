import { useState } from "react";
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Application from "expo-application";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { colors, fonts, spacing } from "../theme";
import { BackButton, Chevron, MinusGlyph, PlusGlyph } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { HeroBanner } from "../components/HeroBanner";
import { HELP_HERO } from "../assets/heroArtSource";
import { noti } from "../utils/noti";

type Props = NativeStackScreenProps<RootStackParamList, "Help">;

// Số phiên bản thật từ native build (app.json version / versionName).
const APP_VERSION = Application.nativeApplicationVersion ?? "0.1.0";

const FAQS: { q: string; a: string }[] = [
  {
    q: "Tìm nhà vệ sinh gần tôi thế nào?",
    a: "Mở tab Trang chủ, bản đồ sẽ định vị GPS và liệt kê WC quanh bạn. Bấm vào pin hoặc thẻ địa điểm để xem chi tiết, bấm Chỉ đường để đi tới đó.",
  },
  {
    q: "Cách lọc WC miễn phí / đang mở?",
    a: "Trên bản đồ hoặc màn Tìm kiếm, bấm các chip nhanh (Miễn phí, Đang mở, Đã xem…) hoặc nút Lọc để mở bộ lọc đầy đủ (bán kính, xe lăn, khu vực tỉnh/phường).",
  },
  {
    q: "Check-in toilet mới ra sao?",
    a: "Bấm nút Check-in ở giữa thanh điều hướng: chụp ảnh toilet, nhập tên + địa chỉ + tiện ích rồi bấm Lưu. Vị trí được lấy theo GPS của bạn lúc đó.",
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
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Hỗ trợ Flushy")}`;
    Linking.openURL(url).catch(() =>
      noti("Liên hệ", `Gửi email về ${SUPPORT_EMAIL}`),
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
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>Trợ giúp & hỗ trợ</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: spacing.xl },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <HeroBanner source={HELP_HERO.source} height={148} />
        <Text style={styles.section}>Câu hỏi thường gặp</Text>
        {FAQS.map((f, i) => {
          const isOpen = open === i;
          return (
            <View key={f.q} style={styles.faq}>
              <TouchableOpacity
                onPress={() => setOpen(isOpen ? null : i)}
                activeOpacity={0.7}
                style={styles.faqHead}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
              >
                <Text style={styles.faqQ} numberOfLines={2}>
                  {f.q}
                </Text>
                {isOpen ? (
                  <MinusGlyph size={16} color={colors.primaryDark} />
                ) : (
                  <PlusGlyph size={16} color={colors.primaryDark} />
                )}
              </TouchableOpacity>
              {isOpen ? <Text style={styles.faqA}>{f.a}</Text> : null}
            </View>
          );
        })}

        <Text style={styles.section}>Liên hệ</Text>
        <TouchableOpacity
          onPress={contact}
          activeOpacity={0.7}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel={`Gửi email tới ${SUPPORT_EMAIL}`}
        >
          <View style={styles.itemIcon}>
            <ArtIcon name="mail" size={30} />
          </View>
          <Text style={styles.itemLabel}>{SUPPORT_EMAIL}</Text>
          <Chevron direction="right" size={13} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity
            onPress={() =>
              noti(
                "Báo lỗi toilet",
                "Mở chi tiết toilet đó, kéo xuống phần đánh giá / Báo cáo vấn đề để gửi thông tin sai lệch.",
              )
            }
          activeOpacity={0.7}
          style={styles.item}
          accessibilityRole="button"
        >
          <View style={styles.itemIcon}>
            <ArtIcon name="flag" size={30} />
          </View>
          <Text style={styles.itemLabel}>Báo thông tin toilet sai</Text>
          <Chevron direction="right" size={13} color={colors.primary} />
        </TouchableOpacity>

        <Text style={styles.section}>Pháp lý</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("Legal", { doc: "terms" })}
          activeOpacity={0.7}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel="Điều khoản sử dụng"
        >
          <View style={styles.itemIcon}>
            <ArtIcon name="document" size={30} />
          </View>
          <Text style={styles.itemLabel}>Điều khoản sử dụng</Text>
          <Chevron direction="right" size={13} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => navigation.navigate("Legal", { doc: "privacy" })}
          activeOpacity={0.7}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel="Chính sách bảo mật"
        >
          <View style={styles.itemIcon}>
            <ArtIcon name="shield" size={30} />
          </View>
          <Text style={styles.itemLabel}>Chính sách bảo mật</Text>
          <Chevron direction="right" size={13} color={colors.primary} />
        </TouchableOpacity>

        <Text style={styles.version}>Flushy · phiên bản {APP_VERSION}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  title: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  section: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
    marginTop: spacing.sm,
  },
  faq: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    paddingVertical: 4,
  },
  faqHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    minHeight: 48,
  },
  faqQ: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  faqA: {
    fontSize: 14,
    color: colors.body,
    fontFamily: fonts.regular,
    lineHeight: 20,
    paddingBottom: 12,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.md,
    minHeight: 60,
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  itemLabel: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.ink, fontFamily: fonts.semiBold },
  version: {
    fontSize: 12,
    color: colors.body,
    textAlign: "center",
    marginTop: spacing.lg,
    fontFamily: fonts.regular,
  },
});
