import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as WebBrowser from "expo-web-browser";
import { BackButton, Chevron } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { affiliateApi } from "../services/affiliate";
import { ApiError } from "../services/api";
import { useToast } from "../stores/toast";
import {
  affiliateCtaLabel,
  affiliateDiscountPercent,
  affiliateProductArtSource,
  formatAffiliatePrice,
} from "../utils/affiliate";
import { colors, fonts, outline, shadow, spacing } from "../theme";
import type { RootStackParamList } from "../navigation/types";

type Props = NativeStackScreenProps<RootStackParamList, "AffiliateProduct">;

export function AffiliateProductDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const [opening, setOpening] = useState(false);
  const viewedIds = useRef<Set<string>>(new Set());

  const detailQuery = useQuery({
    queryKey: ["affiliate", "product", id],
    queryFn: () => affiliateApi.detail(id),
    staleTime: 30_000,
    enabled: Boolean(id),
  });

  const detail = detailQuery.data;

  useEffect(() => {
    if (!detail || viewedIds.current.has(detail.id)) return;
    viewedIds.current.add(detail.id);
    void affiliateApi.recordView(detail.id).catch(() => {});
  }, [detail]);

  const openOffer = async () => {
    if (!detail || opening) return;
    setOpening(true);
    try {
      const url = await affiliateApi.click(detail.id);
      await WebBrowser.openBrowserAsync(url, {
        showTitle: false,
        enableBarCollapsing: true,
      });
    } catch (error) {
      let message = "Chưa mở được ưu đãi. Vui lòng thử lại sau.";
      if (error instanceof ApiError) {
        if (error.status === 404) {
          message = "Sản phẩm không còn khả dụng.";
        } else if (error.status === 429) {
          message = "Bạn thao tác hơi nhanh, vui lòng thử lại sau ít phút.";
        } else if (error.status === 422) {
          message = "Liên kết sản phẩm chưa hợp lệ.";
        }
      } else if (
        error instanceof Error &&
        error.message === "Liên kết sản phẩm chưa hợp lệ."
      ) {
        message = error.message;
      }
      useToast.getState().show(message);
    } finally {
      setOpening(false);
    }
  };

  const notFound = detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
  const mainPrice = detail
    ? detail.priceSale ?? detail.priceOriginal
    : null;
  const discount = detail
    ? affiliateDiscountPercent(detail.priceOriginal, detail.priceSale)
    : null;
  const showOriginal =
    detail?.priceSale != null &&
    detail?.priceOriginal != null &&
    detail.priceSale < detail.priceOriginal;

  const header = (
    <View style={styles.header}>
      <BackButton onPress={() => navigation.goBack()} />
      <Text style={styles.title}>Chi tiết sản phẩm</Text>
      <View style={styles.headerSide} />
    </View>
  );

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
      {header}

      {detailQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.stateDesc}>Đang tải thông tin sản phẩm…</Text>
        </View>
      ) : detailQuery.isError || !detail ? (
        <View style={styles.center}>
          <ArtIcon name="store" size={56} />
          <Text style={styles.stateTitle}>
            {notFound
              ? "Sản phẩm không còn khả dụng"
              : "Không tải được sản phẩm"}
          </Text>
          <Text style={styles.stateDesc}>
            {notFound
              ? "Sản phẩm này có thể đã ngừng giới thiệu. Bạn xem thêm các gợi ý khác trong Góc tiện ích nhé."
              : "Kiểm tra kết nối mạng rồi thử lại nhé."}
          </Text>
          {notFound ? (
            <TouchableOpacity
              onPress={() =>
                navigation.navigate("AffiliateDiscover")
              }
              style={styles.stateBtn}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Text style={styles.stateBtnText}>Xem Góc tiện ích</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => void detailQuery.refetch()}
              style={styles.stateBtn}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Text style={styles.stateBtnText}>Thử lại</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.artCard}>
              <View style={styles.artStage}>
                <Image
                  source={affiliateProductArtSource(detail, detail.category)}
                  style={styles.artImg}
                  resizeMode="cover"
                  accessible={false}
                />
                {detail.featured ? (
                  <View style={styles.artFeatured}>
                    <Text style={styles.artFeaturedText}>Flushy chọn</Text>
                  </View>
                ) : null}
                <View style={styles.artDisclosure}>
                  <Text style={styles.artDisclosureText}>
                    Tiếp thị liên kết
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.metaRow}>
              <View style={styles.metaChip}>
                <ArtIcon name="store" size={15} />
                <Text style={styles.metaText} numberOfLines={1}>
                  {detail.category.name}
                </Text>
              </View>
              <View style={styles.metaChip}>
                <ArtIcon name="mall" size={15} />
                <Text style={styles.metaText} numberOfLines={1}>
                  {detail.provider.name}
                </Text>
              </View>
            </View>

            <View style={styles.headingBlock}>
              <Text style={styles.productName}>{detail.name}</Text>
              <Text style={styles.shortDesc}>{detail.shortDescription}</Text>
            </View>

            <View style={styles.priceCard}>
              {mainPrice != null ? (
                <>
                  <View style={styles.priceRow}>
                    <Text style={styles.priceMain}>
                      {formatAffiliatePrice(mainPrice)}
                    </Text>
                    {discount !== null ? (
                      <View style={styles.discountChip}>
                        <Text style={styles.discountText}>-{discount}%</Text>
                      </View>
                    ) : null}
                  </View>
                  {showOriginal ? (
                    <Text style={styles.priceOriginal}>
                      Giá gốc {formatAffiliatePrice(detail.priceOriginal)}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={styles.priceFallback}>
                  Xem giá ưu đãi tại nhà cung cấp
                </Text>
              )}
              <Text style={styles.priceNote}>{detail.priceNote}</Text>
            </View>

            <View style={styles.reasonCard}>
              <View style={styles.reasonHead}>
                <ArtIcon name="sprout" size={20} />
                <Text style={styles.reasonTitle}>Vì sao Flushy gợi ý</Text>
              </View>
              <Text style={styles.reasonBody}>{detail.reason}</Text>
            </View>

            {detail.description ? (
              <View style={styles.block}>
                <Text style={styles.blockTitle}>Về sản phẩm này</Text>
                <Text style={styles.blockBody}>{detail.description}</Text>
              </View>
            ) : null}

            <View style={styles.disclosureCard}>
              <View style={styles.disclosureIcon}>
                <ArtIcon name="shield" size={20} />
              </View>
              <Text style={styles.disclosureText}>{detail.disclosure}</Text>
            </View>
          </ScrollView>

          <View
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            <Text style={styles.footerHint} numberOfLines={1}>
              Mở trang ưu đãi của {detail.provider.name} · giá có thể thay đổi
            </Text>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => void openOffer()}
              disabled={opening}
              style={[styles.ctaBtn, opening && styles.ctaBtnBusy]}
              accessibilityRole="button"
              accessibilityLabel={
                opening
                  ? "Đang mở ưu đãi"
                  : `${affiliateCtaLabel(detail.ctaLabel)} tại ${detail.provider.name}`
              }
              accessibilityState={{ disabled: opening, busy: opening }}
            >
              {opening ? (
                <ActivityIndicator size="small" color={colors.surface} />
              ) : null}
              <Text style={styles.ctaText}>
                {opening
                  ? "Đang mở ưu đãi…"
                  : affiliateCtaLabel(detail.ctaLabel)}
              </Text>
              {!opening ? (
                <Chevron direction="right" size={12} color={colors.surface} />
              ) : null}
            </TouchableOpacity>
          </View>
        </>
      )}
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
  headerSide: { width: 44 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: spacing.xl,
  },
  stateTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  stateDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  stateBtn: {
    marginTop: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  stateBtnText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  artCard: {
    padding: 3,
    borderRadius: 24,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  artStage: {
    height: 236,
    borderRadius: 21,
    overflow: "hidden",
    backgroundColor: colors.primaryDeep,
  },
  artImg: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  artFeatured: {
    position: "absolute",
    top: 12,
    left: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
  },
  artFeaturedText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.amber,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  artDisclosure: {
    position: "absolute",
    right: 12,
    bottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(6, 60, 64, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.25)",
  },
  artDisclosureText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.semiBold,
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  metaText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.ink,
    includeFontPadding: false,
    textAlignVertical: "center",
    flexShrink: 1,
  },
  headingBlock: { gap: 6 },
  productName: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  shortDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  priceCard: {
    padding: spacing.lg,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.aqua25,
    gap: 4,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  priceMain: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  discountChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.blush,
  },
  discountText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.berry,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  priceOriginal: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.medium,
    color: colors.muted,
    textDecorationLine: "line-through",
  },
  priceFallback: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  priceNote: {
    marginTop: 6,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  reasonCard: {
    padding: spacing.lg,
    borderRadius: 20,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: outline.aqua25,
    gap: 8,
  },
  reasonHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  reasonTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
  reasonBody: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  block: {
    padding: spacing.lg,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 8,
  },
  blockTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  blockBody: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  disclosureCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: spacing.md,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  disclosureIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.surfaceTint,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  disclosureText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 8,
  },
  footerHint: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.medium,
    color: colors.muted,
    textAlign: "center",
  },
  ctaBtn: {
    minHeight: 54,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: spacing.xl,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  ctaBtnBusy: { opacity: 0.75 },
  ctaText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
