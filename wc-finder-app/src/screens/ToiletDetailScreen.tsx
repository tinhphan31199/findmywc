import { useEffect, useState } from "react";
import {
  ActivityIndicator,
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

  return (
    <ScrollView
      style={[styles.root, { paddingTop: insets.top + spacing.sm }]}
      contentContainerStyle={styles.pad}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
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
        >
          <Text style={[styles.heart, hasFav && styles.heartOn]}>
            {hasFav ? "♥" : "♡"}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.name}>{t.name ?? "Nhà vệ sinh công cộng"}</Text>
      {t.address ? <Text style={styles.address}>{t.address}</Text> : null}
      <View style={styles.ratingRow}>
        {t.rating != null && (
          <Text style={styles.rating}>
            ★ {t.rating.toFixed(1)} ({t.review_count} đánh giá)
          </Text>
        )}
        <Text style={[styles.status, t.open_now ? styles.open : styles.unknown]}>
          ● {openLabel(t.open_now)}
        </Text>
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
        <View style={styles.feats}>
          {feats.map(
            ([label, v]) =>
              v && (
                <View key={label} style={styles.badge}>
                  <Text style={styles.badgeText}>✓ {label}</Text>
                </View>
              ),
          )}
        </View>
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

      <Text style={styles.section}>Ảnh ({photos.data?.total ?? 0})</Text>
      <TouchableOpacity
        onPress={() => !upload.isPending && upload.mutate()}
        style={styles.addPhoto}
      >
        <Text style={styles.addPhotoText}>
          {upload.isPending ? "Đang tải..." : "+ Thêm ảnh"}
        </Text>
      </TouchableOpacity>
      {(photos.data?.items ?? []).map((p) => (
        <Text key={p.id} style={styles.photoUrl} numberOfLines={1}>
          {p.url}
        </Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  pad: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  retry: { color: colors.primary, fontWeight: "700", marginTop: spacing.sm },
  header: { flexDirection: "row", alignItems: "center" },
  back: { fontSize: 30, color: colors.ink, width: 30 },
  headerSpacer: { flex: 1 },
  heart: { fontSize: 24, color: colors.muted },
  heartOn: { color: colors.danger },
  name: { fontSize: 18, fontWeight: "800", color: colors.ink },
  address: { fontSize: 11, color: colors.muted },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  rating: { fontSize: 11, color: colors.star },
  status: { fontSize: 11 },
  open: { color: colors.ok },
  unknown: { color: colors.muted },
  line: { fontSize: 15, color: colors.ink, marginBottom: spacing.xs },
  feats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  badge: {
    backgroundColor: colors.chip,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: { color: colors.muted, fontSize: 10 },
  externalLink: {
    color: colors.primary,
    fontSize: 12,
    textAlign: "center",
  },
  section: { fontSize: 17, fontWeight: "800", color: colors.ink, marginTop: spacing.sm },
  addPhoto: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: spacing.md,
    alignItems: "center",
  },
  addPhotoText: { color: colors.primary, fontWeight: "700" },
  photoUrl: { fontSize: 12, color: colors.muted },
});
