import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArtIcon } from "./ArtIcon";
import { CachedImage } from "./CachedImage";
import { PhotoLightbox } from "./PhotoLightbox";
import { XMark } from "./icons";
import type { ReviewItem } from "../types";
import { avatarTile } from "../utils/avatar";
import { thumbUrl } from "../utils/image";
import { timeAgo } from "../utils/format";
import { colors, fonts, spacing } from "../theme";

function authorName(r: ReviewItem): string {
  return r.user?.name || "Khách";
}

// Hermes không đảm bảo Intl cho toLocaleDateString -> tự format dd/mm/yyyy.
function absoluteDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Modal chi tiết 1 thảo luận/đánh giá: đầy đủ nội dung + tác giả, thời
// gian tuyệt đối, điểm sạch sẽ, nguồn và ảnh đính kèm (chạm ảnh để zoom).
export function ReviewDiscussionModal({
  visible,
  review,
  placeName,
  onClose,
}: {
  visible: boolean;
  review: ReviewItem | null;
  placeName?: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [lbIndex, setLbIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!visible) setLbIndex(null);
  }, [visible]);

  if (!review) return null;
  const name = authorName(review);
  const fromGoogle = review.user?.id?.startsWith("google:") ?? false;
  const when = review.created_at ? timeAgo(review.created_at) : "mới đây";
  const absolute = absoluteDate(review.created_at);
  const photos = review.photos ?? [];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.bg}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Đóng thảo luận"
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.handle} />
          <View style={styles.headRow}>
            <View style={styles.headTexts}>
              <Text style={styles.title}>Thảo luận</Text>
              {placeName ? (
                <Text style={styles.subtitle} numberOfLines={1}>
                  {placeName}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityLabel="Đóng thảo luận"
            >
              <XMark size={12} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
          >
            <View style={styles.whoRow}>
              <View style={[styles.avatar, { backgroundColor: avatarTile(name) }]}>
                <Text style={styles.avatarText}>
                  {name.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.whoTexts}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.date}>
                  {absolute ? `${absolute} · ${when}` : when}
                </Text>
              </View>
              <View style={styles.ratingPill}>
                <ArtIcon name="star" size={15} />
                <Text style={styles.ratingStars}>
                  {Math.max(1, Math.min(5, review.rating))}
                </Text>
              </View>
            </View>

            {(review.cleanliness != null || fromGoogle) && (
              <View style={styles.badges}>
                {review.cleanliness != null && (
                  <Text style={styles.cleanPill}>
                    🧼 Sạch sẽ {review.cleanliness}/5
                  </Text>
                )}
                {fromGoogle && (
                  <Text style={styles.sourcePill}>G · Google Maps</Text>
                )}
              </View>
            )}

            {review.comment ? (
              <Text style={styles.comment} selectable>
                {review.comment}
              </Text>
            ) : (
              <Text style={styles.emptyComment}>
                Người dùng chỉ chấm điểm, không để lại nội dung.
              </Text>
            )}

            {photos.length > 0 ? (
              <View style={styles.photoGrid}>
                {photos.map((p, i) => (
                  <TouchableOpacity
                    key={p.id}
                    activeOpacity={0.85}
                    onPress={() => setLbIndex(i)}
                    accessibilityLabel="Phóng to ảnh"
                  >
                    <CachedImage
                      source={{ uri: thumbUrl(p.url) }}
                      style={styles.photo}
                    />
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </View>

        {/* Lightbox lồng trong modal: đóng lightbox trước, modal giữ nguyên. */}
        <PhotoLightbox
          visible={lbIndex != null}
          urls={photos.map((p) => p.url)}
          index={lbIndex ?? 0}
          onClose={() => setLbIndex(null)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: {
    flex: 1,
    backgroundColor: "rgba(6,40,42,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    maxHeight: "85%",
  },
  handle: {
    width: 48,
    height: 5,
    borderRadius: 99,
    backgroundColor: colors.aqua,
    alignSelf: "center",
    marginBottom: spacing.sm,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  headTexts: { flex: 1, minWidth: 0, gap: 2 },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  body: { paddingBottom: spacing.sm },
  whoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  avatarText: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  whoTexts: { flex: 1, minWidth: 0, gap: 2 },
  name: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  date: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  ratingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.amberBg,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexShrink: 0,
  },
  ratingStars: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.amber,
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cleanPill: {
    backgroundColor: colors.skySoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.skyDark,
    overflow: "hidden",
  },
  sourcePill: {
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
    overflow: "hidden",
  },
  comment: {
    fontSize: 15,
    lineHeight: 23,
    fontFamily: fonts.regular,
    color: colors.ink,
    marginTop: spacing.md,
  },
  emptyComment: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    fontStyle: "italic",
    color: colors.muted,
    marginTop: spacing.md,
  },
  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  photo: { width: 150, height: 104, borderRadius: 16 },
});
