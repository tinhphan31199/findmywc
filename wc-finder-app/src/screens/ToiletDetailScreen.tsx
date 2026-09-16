import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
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
import { ensureToken } from "../services/session";
import { toiletApi } from "../services/toilets";
import { useFavorites } from "../stores/favorites";
import { colors, spacing } from "../theme";
import {
  openLabel,
  timeAgo,
  verificationLabel,
} from "../utils/format";

type Props = NativeStackScreenProps<RootStackParamList, "Detail">;

export function ToiletDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const [navigateUrl, setNavigateUrl] = useState<string | null>(null);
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
    mutationFn: async () => {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
      });
      if (picked.canceled || !picked.assets[0]) return null;
      const asset = picked.assets[0];
      await ensureToken();
      await toiletApi.uploadPhoto(
        id,
        asset.uri,
        asset.mimeType ?? "image/jpeg",
      );
      return true;
    },
    onSuccess: (done) => {
      if (!done) return;
      qc.invalidateQueries({ queryKey: ["photos", id] });
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      Alert.alert("Đã tải ảnh lên");
    },
    onError: () => Alert.alert("Lỗi", "Không tải được ảnh."),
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
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <View style={styles.center}>
        <Text>Không tải được chi tiết.</Text>
        <TouchableOpacity onPress={() => detail.refetch()}>
          <Text style={styles.retry}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const t = detail.data;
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
    <View style={styles.root}>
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
                <View style={styles.pinInner} />
              </View>
            </Marker>
          </MapView>
        ) : (
          <View style={styles.mapFallback} />
        )}
        <View style={[styles.mapHeader, { paddingTop: insets.top + spacing.sm }]}>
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
              {hasFav ? "♥" : "♡"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Pen Bottom sheet: pad18 gap12, radius 22 top, overlaps map */}
      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetPad}>
      {/* Pen bottom-sheet: handle + name 18/700 + address 11 muted */}
      <View style={styles.handle} />
      <Text style={styles.name}>{t.name ?? "Nhà vệ sinh công cộng"}</Text>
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
        onPress={() => !upload.isPending && upload.mutate()}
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
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  pinInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#ffffff" },
  // Pen: sheet y283 directly below map area (no overlap), pad18 gap12, r22 top.
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  sheetPad: { padding: 18, gap: 12 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  retry: { color: colors.primary, fontWeight: "700", marginTop: spacing.sm },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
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
  name: { fontSize: 18, fontWeight: "700", color: colors.ink },
  address: { fontSize: 11, color: colors.muted },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 12 },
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
  feats: { flexDirection: "row", flexWrap: "wrap" },
  amenity: { color: colors.muted, fontSize: 10 },
  externalLink: {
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
  addPhotoText: { color: colors.primary, fontWeight: "700" },
  photoStrip: { gap: spacing.sm },
  photoThumb: { width: 160, height: 100, borderRadius: 12 },
});
