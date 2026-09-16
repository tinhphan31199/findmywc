import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { Card, PillButton } from "../components/ui";
import type { RootStackParamList } from "../navigation/types";
import { ApiError } from "../services/api";
import { ensureToken } from "../services/session";
import { toiletApi } from "../services/toilets";
import { useFavorites } from "../stores/favorites";
import { useHistory } from "../stores/history";
import { colors, fonts, spacing } from "../theme";
import {
  openLabel,
  timeAgo,
  verificationLabel,
} from "../utils/format";
import { getPlaceIcon } from "../utils/placeIcon";

type Props = NativeStackScreenProps<RootStackParamList, "Detail">;

export function ToiletDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const [navigateUrl, setNavigateUrl] = useState<string | null>(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const qc = useQueryClient();
  const hasFav = useFavorites((s) => s.has(id));
  const toggleFav = useFavorites((s) => s.toggle);
  const detail = useQuery({
    queryKey: ["toilet", id],
    queryFn: () => toiletApi.detail(id),
  });
  const photos = useQuery({
    queryKey: ["photos", id],
    queryFn: () => toiletApi.photos(id),
    enabled: detail.isSuccess,
  });
  const reviews = useQuery({
    queryKey: ["reviews", id],
    queryFn: () => toiletApi.listReviews(id),
    enabled: detail.isSuccess,
  });
  const upload = useMutation({
    mutationFn: async (source: "camera" | "library") => {
      const pick = async () => {
        if (source === "camera") {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert(
              "Cần quyền camera",
              "Cho phép WC Finder dùng camera để chụp ảnh.",
            );
            return null;
          }
          const shot = await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.8,
            allowsEditing: false,
          });
          if (shot.canceled || !shot.assets[0]) return null;
          return shot.assets[0];
        }
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            "Cần quyền thư viện",
            "Cho phép WC Finder truy cập ảnh để thêm ảnh.",
          );
          return null;
        }
        const picked = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.8,
          allowsEditing: false,
        });
        if (picked.canceled || !picked.assets[0]) return null;
        return picked.assets[0];
      };
      const asset = await pick();
      if (!asset) return null;
      const contentType = asset.mimeType ?? "image/jpeg";
      // Máy chủ chỉ nhận JPG/PNG/WEBP (ảnh iPhone HEIC sẽ bị 422).
      if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
        Alert.alert(
          "Định dạng chưa hỗ trợ",
          "Ảnh này là HEIC, máy chủ chỉ nhận JPG/PNG/WEBP. Hãy chụp ảnh mới hoặc chọn ảnh khác.",
        );
        return null;
      }
      await ensureToken();
      await toiletApi.uploadPhoto(id, asset.uri, contentType);
      return true;
    },
    onSuccess: (done) => {
      if (!done) return;
      qc.invalidateQueries({ queryKey: ["photos", id] });
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      Alert.alert("Đã tải ảnh lên");
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 501) {
        Alert.alert(
          "Máy chủ ảnh chưa sẵn sàng",
          "MinIO chưa chạy hoặc thiếu cấu hình S3. Hãy chạy docker compose và thử lại.",
        );
      } else if (e instanceof ApiError && e.status === 413) {
        Alert.alert("Ảnh quá lớn", "Chọn ảnh dưới 5MB rồi thử lại.");
      } else if (
        e instanceof ApiError &&
        (e.status === 422 || e.status === 400)
      ) {
        Alert.alert(
          "Ảnh không hợp lệ",
          "Máy chủ chỉ nhận ảnh JPG/PNG/WEBP dưới 5MB.",
        );
      } else if (e instanceof ApiError && e.status === 502) {
        Alert.alert(
          "Máy chủ ảnh đang lỗi",
          "Không đẩy được ảnh lên kho lưu trữ. Thử lại sau ít phút.",
        );
      } else if (e instanceof TypeError) {
        Alert.alert(
          "Không kết nối được máy chủ ảnh",
          "Điện thoại không mở được MinIO (kiểm tra cùng Wi-Fi và API đã restart sau khi cập nhật).",
        );
      } else if ((e as { s3Status?: number } | null)?.s3Status === 403) {
        Alert.alert(
          "Máy chủ từ chối upload",
          "Link upload hết hạn hoặc bucket chưa cho phép ghi. Restart API rồi thử lại.",
        );
      } else {
        Alert.alert("Lỗi", "Không tải được ảnh. Kiểm tra mạng rồi thử lại.");
      }
    },
  });

  const pickPhotoSource = () => {
    if (upload.isPending) return;
    Alert.alert("Thêm ảnh", "Chọn nguồn ảnh", [
      { text: "Chụp ảnh", onPress: () => upload.mutate("camera") },
      { text: "Chọn từ thư viện", onPress: () => upload.mutate("library") },
      { text: "Hủy", style: "cancel" },
    ]);
  };

  const submitReview = useMutation({
    mutationFn: async () => {
      await ensureToken();
      return toiletApi.addReview(id, {
        rating: stars,
        comment: comment.trim() || undefined,
      });
    },
    onSuccess: () => {
      setComment("");
      qc.invalidateQueries({ queryKey: ["reviews", id] });
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      useHistory
        .getState()
        .log(
          "review",
          `Đánh giá ${stars}★ ${t.name ?? "Nhà vệ sinh công cộng"}`,
          comment.trim() || null,
          id,
        );
      Alert.alert("Cảm ơn!", "Đánh giá của bạn đã được ghi nhận.");
    },
    onError: (e) => {
      if (e instanceof ApiError && (e.status === 422 || e.status === 400)) {
        Alert.alert(
          "Đánh giá chưa hợp lệ",
          "Hãy chọn số sao (1–5) và viết nội dung dưới 2000 ký tự.",
        );
      } else {
        Alert.alert("Lỗi", "Không gửi được đánh giá. Thử lại sau.");
      }
    },
  });

  useEffect(() => {
    const lat = detail.data?.location.latitude;
    const lng = detail.data?.location.longitude;
    if (lat != null && lng != null) {
      setNavigateUrl(
        `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
      );
    }
  }, [detail.data]);

  if (detail.isLoading) {
    return (
      <View
        style={[
          styles.center,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <View
        style={[
          styles.center,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <Text>Không tải được chi tiết.</Text>
        <TouchableOpacity onPress={() => detail.refetch()}>
          <Text style={styles.retry}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const t = detail.data;
  const placeIcon = getPlaceIcon(t.toilet_type, t.name);
  const feats: [string, boolean | null][] = [
    ["Miễn phí", t.is_free],
    ["Xe lăn", t.features.wheelchair],
    ["Chỗ thay tã", t.features.baby_changing],
    ["Vòi xịt", t.features.bidet],
  ];

  const dLat = t.location.latitude;
  const dLng = t.location.longitude;
  const hasCoords = dLat != null && dLng != null;

  return (
    <View
      style={[
        styles.root,
        { paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >
      {/* Pen Map area h255 */}
      <View style={styles.mapArea}>
        {hasCoords ? (
          <MapView
            style={styles.map}
            provider={PROVIDER_GOOGLE}
            initialRegion={{
              latitude: dLat!,
              longitude: dLng!,
              latitudeDelta: 0.012,
              longitudeDelta: 0.012,
            }}
          >
            <Marker coordinate={{ latitude: dLat!, longitude: dLng! }}>
              <View style={styles.pin}>
                <Text style={styles.pinEmoji}>{placeIcon.emoji}</Text>
              </View>
            </Marker>
          </MapView>
        ) : (
          <View style={styles.mapFallback} />
        )}
        <View
          style={[
            styles.mapHeader,
            {
              paddingTop: insets.top + spacing.sm,
              paddingLeft: spacing.lg + insets.left,
              paddingRight: spacing.lg + insets.right,
            },
          ]}
        >
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={12}
            style={styles.mapBtn}
          >
            <Text style={styles.back}>‹</Text>
          </TouchableOpacity>
          <View style={styles.headerSpacer} />
          <TouchableOpacity
            onPress={() =>
              toggleFav({
                id,
                name: t.name,
                toilet_type: t.toilet_type ?? null,
                latitude: t.location.latitude ?? 0,
                longitude: t.location.longitude ?? 0,
                distance_meters: 0,
                walking_minutes: 0,
                is_free: t.is_free,
                open_now: t.open_now,
                rating: t.rating,
                review_count: t.review_count,
                verification_status: t.verification.status,
                last_verified_at: t.verification.last_verified_at,
              })
            }
            hitSlop={12}
            style={styles.mapBtn}
          >
            <Text style={[styles.heart, hasFav && styles.heartOn]}>
              {hasFav ? "♥︎" : "♡︎"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Pen Bottom sheet: pad18 gap12, radius 22 top, overlaps map */}
      <ScrollView
        style={styles.sheet}
        contentContainerStyle={[
          styles.sheetPad,
          {
            paddingBottom: 18 + insets.bottom,
            paddingLeft: 18 + insets.left,
            paddingRight: 18 + insets.right,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
      {/* Pen bottom-sheet: handle + name 18/700 + address 11 muted */}
      <View style={styles.handle} />
      <Text style={styles.name}>
        {placeIcon.emoji} {t.name ?? "Nhà vệ sinh công cộng"}
      </Text>
      <Text style={styles.typeLabel}>{placeIcon.label}</Text>
      <Text style={styles.address}>
        {t.address ?? "Công viên 23 Tháng 9, Quận 1"}
      </Text>
      <View style={styles.ratingRow}>
        <Text style={styles.rating}>
          {t.rating != null
            ? `★ ${t.rating.toFixed(1)} (${t.review_count} đánh giá)`
            : "★ --"}
        </Text>
        <Text style={[styles.status, t.open_now ? styles.open : styles.unknown]}>
          ● {openLabel(t.open_now)}
        </Text>
      </View>

      {/* Pen photos strip h100 r12 */}
      {(photos.data?.items ?? []).length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.photoStrip}
        >
          {(photos.data?.items ?? []).map((p) => (
            <Image
              key={p.id}
              source={{ uri: p.url }}
              style={styles.photoThumb}
            />
          ))}
        </ScrollView>
      ) : (
        <View style={styles.photoPlaceholder}>
          <Text style={styles.photoPlaceholderText}>Chưa có ảnh</Text>
        </View>
      )}
      <TouchableOpacity
        onPress={pickPhotoSource}
        style={styles.addPhoto}
      >
        <Text style={styles.addPhotoText}>
          {upload.isPending ? "Đang tải..." : "+ Thêm ảnh"}
        </Text>
      </TouchableOpacity>

      {/* Pen amenities row: ✓ muted 10pt */}
      <View style={styles.feats}>
        {feats.map(
          ([label, v]) =>
            v && (
              <Text key={label} style={styles.amenity}>
                ✓ {label}
              </Text>
            ),
        )}
      </View>
      <Card>
        <Text style={styles.line}>
          {t.is_free ? "Miễn phí" : "Có phí"} ·{" "}
          {verificationLabel(t.verification.status)}
          {t.verification.last_verified_at
            ? ` · ${timeAgo(t.verification.last_verified_at)}`
            : ""}
        </Text>
        {t.opening_hours ? (
          <Text style={styles.line}>Giờ mở cửa: {t.opening_hours}</Text>
        ) : null}
      </Card>

      <PillButton
        title="Chỉ đường"
        onPress={() => navigation.navigate("Directions", { id })}
      />
      {navigateUrl && (
        <TouchableOpacity onPress={() => Linking.openURL(navigateUrl)}>
          <Text style={styles.externalLink}>Mở bằng Google Maps ↗</Text>
        </TouchableOpacity>
      )}

      {/* Reviews */}
      <Text style={styles.sectionTitle}>
        Đánh giá{reviews.data ? ` (${reviews.data.total})` : ""}
      </Text>
      <Card>
        <Text style={styles.formLabel}>Chấm điểm của bạn</Text>
        <View style={styles.starRow}>
          {[1, 2, 3, 4, 5].map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => setStars(s)}
              hitSlop={10}
              accessibilityLabel={`Chấm ${s} sao`}
            >
              <Text style={[styles.star, s <= stars && styles.starOn]}>
                ★
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <TextInput
          style={styles.commentInput}
          placeholder="Chia sẻ trải nghiệm: sạch sẽ? có vòi xịt? mất phí?"
          placeholderTextColor={colors.muted}
          multiline
          value={comment}
          onChangeText={setComment}
          maxLength={2000}
        />
        <TouchableOpacity
          style={[
            styles.submitBtn,
            submitReview.isPending && styles.submitBtnDisabled,
          ]}
          onPress={() => !submitReview.isPending && submitReview.mutate()}
          activeOpacity={0.8}
        >
          <Text style={styles.submitText}>
            {submitReview.isPending ? "Đang gửi..." : `Gửi đánh giá ${stars}★`}
          </Text>
        </TouchableOpacity>
      </Card>
      {reviews.isLoading ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : reviews.isError ? (
        <TouchableOpacity onPress={() => reviews.refetch()}>
          <Text style={styles.retry}>Không tải được đánh giá. Thử lại</Text>
        </TouchableOpacity>
      ) : (reviews.data?.items ?? []).length === 0 ? (
        <Text style={styles.emptyReviews}>Chưa có đánh giá nào.</Text>
      ) : (
        (reviews.data?.items ?? []).map((r) => (
          <Card key={r.id}>
            <Text style={styles.reviewRating}>
              {"★".repeat(Math.max(1, Math.min(5, r.rating)))} ·{" "}
              {r.created_at ? timeAgo(r.created_at) : "mới đây"}
            </Text>
            {r.comment ? <Text style={styles.line}>{r.comment}</Text> : null}
          </Card>
        ))
      )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  // Pen: Map area h255 full-bleed.
  mapArea: { height: 255, backgroundColor: colors.canvas },
  map: { flex: 1 },
  mapFallback: { flex: 1, backgroundColor: colors.canvas },
  mapHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
  },
  mapBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  pinEmoji: { fontSize: 19 },
  // Pen: sheet y283 directly below map area (no overlap), pad18 gap12, r22 top.
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    minWidth: 0,
  },
  sheetPad: { padding: 18, gap: 12, flexGrow: 1, minWidth: 0 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  retry: { color: colors.primary, fontWeight: "700", fontFamily: fonts.bold, marginTop: spacing.sm },
  sectionTitle: { fontSize: 15, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink },
  formLabel: { fontSize: 13, fontWeight: "600", fontFamily: fonts.semiBold, color: colors.ink },
  starRow: { flexDirection: "row", gap: 6, marginVertical: spacing.sm },
  star: { fontSize: 34, color: colors.line },
  starOn: { color: colors.star },
  commentInput: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: spacing.md,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.ink,
    minHeight: 76,
    textAlignVertical: "top",
    marginBottom: spacing.sm,
  },
  submitBtn: {
    backgroundColor: colors.accentDark,
    borderRadius: 999,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitText: { color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 13 },
  emptyReviews: { fontSize: 12, color: colors.muted },
  reviewRating: { fontSize: 12, color: colors.star, marginBottom: 4 },
  header: { flexDirection: "row", alignItems: "center" },
  back: { fontSize: 22, color: colors.ink },
  headerSpacer: { flex: 1 },
  heart: { fontSize: 20, color: colors.muted },
  heartOn: { color: colors.danger },
  // Pen: handle left-aligned at padding edge (x18), not centered.
  handle: {
    width: 38,
    height: 4,
    borderRadius: 99,
    backgroundColor: colors.line,
    alignSelf: "flex-start",
  },
  name: { fontSize: 18, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, flexShrink: 1, minWidth: 0 },
  typeLabel: { fontSize: 12, color: colors.primary, fontWeight: "600", fontFamily: fonts.semiBold },
  address: { fontSize: 11, color: colors.muted, flexShrink: 1, minWidth: 0 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap", minWidth: 0 },
  rating: { fontSize: 11, color: colors.star },
  status: { fontSize: 11 },
  photoPlaceholder: {
    height: 100,
    borderRadius: 12,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  photoPlaceholderText: { color: colors.muted, fontSize: 11 },
  open: { color: colors.ok },
  unknown: { color: colors.muted },
  line: { fontSize: 15, color: colors.ink, marginBottom: spacing.xs },
  // Pen Amenities frame has no gap: items sit edge to edge.
  feats: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 6, minWidth: 0 },
  amenity: { color: colors.muted, fontSize: 10, flexShrink: 1 },
  externalLink: {fontFamily: fonts.regular, 
    color: colors.primary,
    fontSize: 12,
    textAlign: "center",
  },
  addPhoto: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: spacing.md,
    alignItems: "center",
  },
  addPhotoText: { color: colors.primary, fontWeight: "700", fontFamily: fonts.bold },
  photoStrip: { gap: spacing.sm },
  photoThumb: { width: 160, height: 100, borderRadius: 12 },
});
