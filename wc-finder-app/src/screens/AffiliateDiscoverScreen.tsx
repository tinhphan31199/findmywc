import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { BackButton, Chevron } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { AFFILIATE_ART } from "../assets/affiliateArtSource";
import { affiliateApi, type AffiliateCollection, type AffiliateProductCard } from "../services/affiliate";
import {
  affiliateCtaLabel,
  affiliateDiscountPercent,
  affiliateProductArtSource,
  formatAffiliatePrice,
} from "../utils/affiliate";
import { colors, fonts, outline, shadow, spacing } from "../theme";
import type { RootStackParamList } from "../navigation/types";

type Props = NativeStackScreenProps<RootStackParamList, "AffiliateDiscover">;

const FALLBACK_DISCLOSURE =
  "Một số sản phẩm là liên kết tiếp thị. Flushy có thể nhận hoa hồng nếu bạn mua qua liên kết, giá bạn trả không đổi.";

function ProductCard({
  product,
  collection,
  onPress,
}: {
  product: AffiliateProductCard;
  collection: AffiliateCollection;
  onPress: () => void;
}) {
  const mainPrice = product.priceSale ?? product.priceOriginal;
  const discount = affiliateDiscountPercent(
    product.priceOriginal,
    product.priceSale,
  );
  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={onPress}
      style={styles.productCard}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatAffiliatePrice(mainPrice)}, xem chi tiết`}
    >
      <View style={styles.productTop}>
        <View style={styles.productArtWrap}>
          <Image
            source={affiliateProductArtSource(product, collection)}
            style={styles.productArt}
            resizeMode="cover"
            accessible={false}
          />
        </View>
        <View style={styles.productInfo}>
          <View style={styles.productNameRow}>
            <Text style={styles.productName} numberOfLines={2}>
              {product.name}
            </Text>
            {product.featured ? (
              <View style={styles.featuredChip}>
                <Text style={styles.featuredChipText}>Nổi bật</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.productShort} numberOfLines={2}>
            {product.shortDescription}
          </Text>
          <View style={styles.productPriceRow}>
            <Text style={styles.productPrice}>
              {formatAffiliatePrice(mainPrice)}
            </Text>
            {discount !== null ? (
              <View style={styles.discountChip}>
                <Text style={styles.discountChipText}>-{discount}%</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.productProvider} numberOfLines={1}>
            {product.provider.name}
          </Text>
        </View>
      </View>

      <View style={styles.reasonBox}>
        <ArtIcon name="sprout" size={18} />
        <Text style={styles.reasonText} numberOfLines={3}>
          <Text style={styles.reasonLabel}>Vì sao Flushy gợi ý: </Text>
          {product.reason}
        </Text>
      </View>

      <View style={styles.productFooter}>
        <Text style={styles.productCta}>
          {affiliateCtaLabel(product.ctaLabel)}
        </Text>
        <Chevron direction="right" size={12} color={colors.primaryDark} />
      </View>
    </TouchableOpacity>
  );
}

function FeaturedCard({
  product,
  collection,
  onPress,
}: {
  product: AffiliateProductCard;
  collection: AffiliateCollection | undefined;
  onPress: () => void;
}) {
  const mainPrice = product.priceSale ?? product.priceOriginal;
  const discount = affiliateDiscountPercent(
    product.priceOriginal,
    product.priceSale,
  );
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={styles.featuredCard}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, nổi bật, ${formatAffiliatePrice(mainPrice)}`}
    >
      <View style={styles.featuredArtWrap}>
        <Image
          source={affiliateProductArtSource(product, collection)}
          style={styles.featuredArt}
          resizeMode="cover"
          accessible={false}
        />
        <View style={styles.featuredBadge}>
          <Text style={styles.featuredBadgeText}>Flushy chọn</Text>
        </View>
      </View>
      <Text style={styles.featuredName} numberOfLines={2}>
        {product.name}
      </Text>
      <View style={styles.featuredPriceRow}>
        <Text style={styles.featuredPrice}>
          {formatAffiliatePrice(mainPrice)}
        </Text>
        {discount !== null ? (
          <Text style={styles.featuredDiscount}>-{discount}%</Text>
        ) : null}
      </View>
      <View style={styles.featuredFooter}>
        <Text style={styles.featuredProvider} numberOfLines={1}>
          {product.provider.name}
        </Text>
        <Chevron direction="right" size={11} color={colors.primaryDark} />
      </View>
    </TouchableOpacity>
  );
}

export function AffiliateDiscoverScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [categorySlug, setCategorySlug] = useState<string | null>(null);

  const discover = useQuery({
    queryKey: ["affiliate", "discover"],
    queryFn: () => affiliateApi.discover(),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const data = discover.data;
  const collections = data?.collections ?? [];
  const featured = data?.featured ?? [];
  const activeCollection = categorySlug
    ? collections.find((item) => item.slug === categorySlug) ?? null
    : null;
  const visibleCollections = activeCollection
    ? [activeCollection]
    : collections;
  const totalProducts = collections.reduce(
    (sum, collection) => sum + collection.products.length,
    0,
  );
  const featuredCollection = (product: AffiliateProductCard) =>
    collections.find((collection) =>
      collection.products.some((item) => item.id === product.id),
    );

  useEffect(() => {
    if (!data || !categorySlug) return;
    if (!data.collections.some((item) => item.slug === categorySlug)) {
      setCategorySlug(null);
    }
  }, [data, categorySlug]);

  const header = (
    <View style={styles.header}>
      <BackButton onPress={() => navigation.goBack()} />
      <Text style={styles.title}>Góc tiện ích</Text>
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

      {discover.isPending && !data ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Đang mở Góc tiện ích…</Text>
        </View>
      ) : discover.isError && !data ? (
        <View style={styles.center}>
          <ArtIcon name="store" size={56} />
          <Text style={styles.errorTitle}>Không tải được Góc tiện ích</Text>
          <Text style={styles.errorDesc}>
            Kiểm tra kết nối mạng rồi thử lại nhé.
          </Text>
          <TouchableOpacity
            onPress={() => void discover.refetch()}
            style={styles.retryBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: spacing.xxl + Math.max(insets.bottom, 8) },
          ]}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical
          refreshControl={
            <RefreshControl
              refreshing={discover.isRefetching && !discover.isPending}
              onRefresh={() => void discover.refetch()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <View style={styles.heroCard}>
            <View style={styles.heroStage}>
              <Image
                source={AFFILIATE_ART.AFFILIATE_HERO.source}
                style={styles.heroImg}
                resizeMode="cover"
                accessible={false}
              />
              <View style={styles.heroOverlay}>
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>
                    Tiếp thị liên kết · Flushy
                  </Text>
                </View>
                <Text style={styles.heroTitle}>
                  Tiện ích cho mỗi chuyến đi
                </Text>
                <Text style={styles.heroSub}>
                  Món nhỏ Flushy chọn sẵn cho WC công cộng, du lịch 2 ngày và
                  chuyến đi xe máy.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.disclosureCard}>
            <View style={styles.disclosureIcon}>
              <ArtIcon name="shield" size={20} />
            </View>
            <Text style={styles.disclosureText}>
              {data?.disclosure ?? FALLBACK_DISCLOSURE}
            </Text>
          </View>

          {collections.length === 0 ? (
            <View style={styles.emptyCard}>
              <Image
                source={AFFILIATE_ART.AFFILIATE_EMPTY.source}
                style={styles.emptyArt}
                resizeMode="cover"
                accessible={false}
              />
              <Text style={styles.emptyTitle}>
                Góc tiện ích đang được chuẩn bị
              </Text>
              <Text style={styles.emptyDesc}>
                Flushy sẽ sớm gợi ý những món đồ nhỏ hữu ích cho mỗi chuyến đi
                của bạn.
              </Text>
              <TouchableOpacity
                onPress={() => void discover.refetch()}
                style={styles.emptyBtn}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <Text style={styles.emptyBtnText}>Tải lại</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
                style={styles.chipScroll}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setCategorySlug(null)}
                  style={[
                    styles.collectionChip,
                    categorySlug === null && styles.collectionChipActive,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: categorySlug === null }}
                  accessibilityLabel={`Xem tất cả ${totalProducts} sản phẩm`}
                >
                  <Text
                    style={[
                      styles.collectionChipText,
                      categorySlug === null && styles.collectionChipTextActive,
                    ]}
                  >
                    Tất cả
                  </Text>
                  <View
                    style={[
                      styles.collectionCount,
                      categorySlug === null && styles.collectionCountActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.collectionCountText,
                        categorySlug === null &&
                          styles.collectionCountTextActive,
                      ]}
                    >
                      {totalProducts}
                    </Text>
                  </View>
                </TouchableOpacity>
                {collections.map((collection) => {
                  const active = categorySlug === collection.slug;
                  return (
                    <TouchableOpacity
                      key={collection.id}
                      activeOpacity={0.8}
                      onPress={() => setCategorySlug(collection.slug)}
                      style={[
                        styles.collectionChip,
                        active && styles.collectionChipActive,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${collection.name}, ${collection.products.length} sản phẩm`}
                    >
                      <Text
                        style={[
                          styles.collectionChipText,
                          active && styles.collectionChipTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {collection.name}
                      </Text>
                      <View
                        style={[
                          styles.collectionCount,
                          active && styles.collectionCountActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.collectionCountText,
                            active && styles.collectionCountTextActive,
                          ]}
                        >
                          {collection.products.length}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {!activeCollection && featured.length > 0 ? (
                <View style={styles.section}>
                  <View style={styles.sectionHead}>
                    <View style={styles.sectionTitleRow}>
                      <ArtIcon name="star" size={20} />
                      <Text style={styles.sectionTitle}>
                        Flushy chọn cho bạn
                      </Text>
                    </View>
                    <Text style={styles.sectionMeta}>
                      {featured.length} gợi ý nổi bật
                    </Text>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.featuredRow}
                    style={styles.featuredScroll}
                  >
                    {featured.map((product) => (
                      <FeaturedCard
                        key={product.id}
                        product={product}
                        collection={featuredCollection(product)}
                        onPress={() =>
                          navigation.navigate("AffiliateProduct", {
                            id: product.id,
                          })
                        }
                      />
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {visibleCollections.map((collection) => (
                <View key={collection.id} style={styles.section}>
                  <View style={styles.collectionHead}>
                    <View style={styles.collectionThumbWrap}>
                      <Image
                        source={affiliateProductArtSource(
                          { imageKey: null, imageUrl: null },
                          collection,
                        )}
                        style={styles.collectionThumb}
                        resizeMode="cover"
                        accessible={false}
                      />
                    </View>
                    <View style={styles.collectionHeadBody}>
                      <Text style={styles.sectionTitle}>
                        {collection.name}
                      </Text>
                      {collection.description ? (
                        <Text style={styles.collectionDesc}>
                          {collection.description}
                        </Text>
                      ) : null}
                      <Text style={styles.sectionMeta}>
                        {collection.products.length} sản phẩm gợi ý
                      </Text>
                    </View>
                  </View>

                  <View style={styles.productList}>
                    {collection.products.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        collection={collection}
                        onPress={() =>
                          navigation.navigate("AffiliateProduct", {
                            id: product.id,
                          })
                        }
                      />
                    ))}
                  </View>
                </View>
              ))}

              <Text style={styles.footNote}>
                Giá và chương trình khuyến mãi có thể thay đổi theo nhà cung
                cấp. Flushy chỉ gợi ý, bạn mua trực tiếp tại nơi bán.
              </Text>
            </>
          )}
        </ScrollView>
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
  loadingText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
    color: colors.body,
  },
  errorTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  errorDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: {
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
    gap: spacing.lg,
  },
  heroCard: {
    padding: 3,
    borderRadius: 24,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  heroStage: {
    height: 184,
    borderRadius: 21,
    overflow: "hidden",
    backgroundColor: colors.primaryDeep,
  },
  heroImg: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  heroOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    backgroundColor: "rgba(6, 60, 64, 0.82)",
    gap: 4,
  },
  heroBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.28)",
  },
  heroBadgeText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
    letterSpacing: 0.2,
  },
  heroTitle: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.surface,
  },
  heroSub: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: "rgba(255, 255, 255, 0.9)",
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
  chipScroll: { marginHorizontal: -spacing.lg },
  chipRow: {
    paddingHorizontal: spacing.lg,
    gap: 8,
    alignItems: "center",
  },
  collectionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  collectionChipActive: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
    ...shadow.card,
  },
  collectionChipText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.ink,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  collectionChipTextActive: { color: colors.surface },
  collectionCount: {
    minWidth: 20,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  collectionCountActive: { backgroundColor: "rgba(255, 255, 255, 0.22)" },
  collectionCountText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  collectionCountTextActive: { color: colors.surface },
  section: { gap: spacing.md },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    flexShrink: 1,
  },
  sectionMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.muted,
  },
  featuredScroll: { marginHorizontal: -spacing.lg },
  featuredRow: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  featuredCard: {
    width: 224,
    padding: 10,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 8,
    ...shadow.card,
  },
  featuredArtWrap: {
    height: 128,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: colors.canvas,
  },
  featuredArt: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  featuredBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
  },
  featuredBadgeText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.amber,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  featuredName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    minHeight: 38,
  },
  featuredPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  featuredPrice: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  featuredDiscount: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.berry,
  },
  featuredFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  featuredProvider: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.medium,
    color: colors.muted,
  },
  collectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  collectionThumbWrap: {
    width: 58,
    height: 58,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 2,
    flexShrink: 0,
  },
  collectionThumb: { width: "100%", height: "100%", borderRadius: 15 },
  collectionHeadBody: { flex: 1, minWidth: 0, gap: 2 },
  collectionDesc: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  productList: { gap: spacing.md },
  productCard: {
    padding: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 10,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  productTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  productArtWrap: {
    width: 92,
    height: 92,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.line,
    flexShrink: 0,
  },
  productArt: { width: "100%", height: "100%" },
  productInfo: { flex: 1, minWidth: 0, gap: 4 },
  productNameRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
  },
  productName: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  featuredChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
    flexShrink: 0,
  },
  featuredChipText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.amber,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  productShort: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  productPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  productPrice: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  discountChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.blush,
  },
  discountChipText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    color: colors.berry,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  productProvider: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.medium,
    color: colors.muted,
  },
  reasonBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: outline.aqua25,
  },
  reasonText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  reasonLabel: {
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
  productFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  productCta: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  emptyCard: {
    alignItems: "center",
    padding: spacing.xl,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 10,
    ...shadow.card,
  },
  emptyArt: {
    width: 176,
    height: 176,
    borderRadius: 28,
    backgroundColor: colors.canvas,
  },
  emptyTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  emptyDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  emptyBtn: {
    marginTop: 4,
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyBtnText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  footNote: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
    textAlign: "center",
    paddingHorizontal: spacing.sm,
  },
});
