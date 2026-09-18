import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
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
import { PhotoLightbox } from "../components/PhotoLightbox";
import { PlaceGlyph, BackButton, XMark, ToiletGlyph } from "../components/icons";
import { MarkerGlyph } from "../components/markerArt";
import { CachedImage } from "../components/CachedImage";
import type { RootStackParamList } from "../navigation/types";
import { ApiError } from "../services/api";
import { ensureToken } from "../services/session";
import { toiletApi } from "../services/toilets";
import { compressImageAsync } from "../utils/compressImage";
import { sanitizeText } from "../utils/validation";
import { thumbUrl } from "../utils/image";
import { useFavorites } from "../stores/favorites";
import { useHistory } from "../stores/history";
import { useNotiDialog } from "../stores/dialog";
import { requireLogin } from "../utils/requireAuth";
import { noti } from "../utils/noti";
import { colors, fonts, kawaiiMapStyle, spacing } from "../theme";
import { openLabel, statusColor, timeAgo, verificationLabel } from "../utils/format";
import { getPlaceIcon } from "../utils/placeIcon";

type Props = NativeStackScreenProps<RootStackParamList, "Detail">;

// Nhãn cảm xúc theo sao: feedback tức thì, user thấy được "giọng" đánh giá.
const RATING_LABELS = [
  "",
  "Tệ quá, cần cải thiện 😞",
  "Chưa ổn lắm 😐",
  "Tạm được 🙂",
  "Sạch sẽ, ưng ý 😊",
  "Tuyệt vời, highly recommend! 🤩",
];

// Avatar pastel theo tên: humanize + rhythm, thay vì một màu đơn điệu.
function avatarTile(name: string): string {
  const tiles = ["#DFF6F4", "#DFF3E7", "#DBF1FD", "#FFE3C2", "#FFD9E6", "#E2D9FD"];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return tiles[h % tiles.length];
}

export function ToiletDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const [navigateUrl, setNavigateUrl] = useState<string | null>(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  // Lightbox phóng to ảnh: chạm thumbnail để xem full-res + pinch-zoom.
  const [lightbox, setLightbox] = useState<{
    urls: string[];
    index: number;
  } | null>(null);
  // Ảnh đính kèm khi gửi đánh giá (tối đa 3, chụp hoặc từ thư viện).
  const [reviewPhotos, setReviewPhotos] = useState<{ uri: string; mimeType: string }[]>(
    [],
  );
  const qc = useQueryClient();
  const hasFav = useFavorites((s) => s.has(id));
  const toggleFav = useFavorites((s) => s.toggle);
  const detail = useQuery({
    queryKey: ["toilet", id],
    queryFn: () => toiletApi.detail(id),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 2,
  });
  const photos = useQuery({
    queryKey: ["photos", id],
    queryFn: () => toiletApi.photos(id),
    enabled: detail.isSuccess,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 2,
  });
  const reviews = useQuery({
    queryKey: ["reviews", id],
    queryFn: () => toiletApi.listReviews(id),
    enabled: detail.isSuccess,
    staleTime: 30_000,
    retry: 2,
  });
  // Tự tạo Tổng quan bằng Gemini khi toilet chưa có content: gọi 1 lần
  // khi detail về. BE đã lưu content vào DB (t.content + commit) nên ở đây
  // chỉ vá vào cache để render ngay, rồi invalidate để lần đọc sau lấy
  // đúng dữ liệu đã lưu trong DB.
  const describeStarted = useRef(false);
  const describe = useMutation({
    mutationFn: () => toiletApi.describe(id),
    onSuccess: (res) => {
      qc.setQueryData(["toilet", id], (old: typeof detail.data) =>
        old ? { ...old, content: res.content } : old,
      );
      qc.invalidateQueries({ queryKey: ["toilet", id] });
    },
  });
  useEffect(() => {
    if (detail.data && !detail.data.content && !describeStarted.current) {
      describeStarted.current = true;
      describe.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.data]);
  // Tự tìm ảnh liên quan bằng Gemini khi toilet chưa có ảnh: gọi 1 lần
  // khi photos về rỗng. BE đã lưu URL vào DB nên ở đây chỉ invalidate
  // để đọc lại và view lên.
  const fetchImagesStarted = useRef(false);
  const fetchImages = useMutation({
    mutationFn: () => toiletApi.fetchImages(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["photos", id] });
      qc.invalidateQueries({ queryKey: ["toilet", id] });
    },
  });
  useEffect(() => {
    if (
      detail.isSuccess &&
      photos.isSuccess &&
      (photos.data?.items ?? []).length === 0 &&
      !fetchImagesStarted.current
    ) {
      fetchImagesStarted.current = true;
      fetchImages.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos.isSuccess, photos.data]);
  // Mở camera / thư viện của thiết bị, nén về JPEG rồi trả về
  // {uri, mimeType} (null nếu hủy). Nén giúp ảnh 3-8MB còn vài trăm KB
  // và convert HEIC iPhone sang JPEG mà BE nhận được.
  const pickImageAsset = async (source: "camera" | "library") => {
    const raw = await (async () => {
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          noti("Cần quyền camera", "Cho phép Flushy dùng camera để chụp ảnh.");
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
        noti("Cần quyền thư viện", "Cho phép Flushy truy cập ảnh để thêm ảnh.");
        return null;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
        allowsEditing: false,
      });
      if (picked.canceled || !picked.assets[0]) return null;
      return picked.assets[0];
    })();
    if (!raw) return null;
    const out = await compressImageAsync(raw.uri, raw.width, raw.height);
    return { uri: out.uri, mimeType: out.mimeType };
  };

  // Máy chủ chỉ nhận JPG/PNG/WEBP (ảnh iPhone HEIC sẽ bị 422).
  const checkImageType = (contentType: string) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
      noti(
        "Định dạng chưa hỗ trợ",
        "Ảnh này là HEIC, máy chủ chỉ nhận JPG/PNG/WEBP. Hãy chụp ảnh mới hoặc chọn ảnh khác.",
      );
      return false;
    }
    return true;
  };

  const upload = useMutation({
    mutationFn: async (source: "camera" | "library") => {
      const asset = await pickImageAsset(source);
      if (!asset) return null;
      const contentType = asset.mimeType ?? "image/jpeg";
      if (!checkImageType(contentType)) return null;
      await ensureToken();
      await toiletApi.uploadPhoto(id, asset.uri, contentType);
      return true;
    },
    onSuccess: (done) => {
      if (!done) return;
      qc.invalidateQueries({ queryKey: ["photos", id] });
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      noti("Đã tải ảnh lên");
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 501) {
        noti(
          "Máy chủ ảnh chưa sẵn sàng",
          "MinIO chưa chạy hoặc thiếu cấu hình S3. Hãy chạy docker compose và thử lại.",
        );
      } else if (e instanceof ApiError && e.status === 413) {
        noti("Ảnh quá lớn", "Chọn ảnh dưới 5MB rồi thử lại.");
      } else if (e instanceof ApiError && (e.status === 422 || e.status === 400)) {
        noti("Ảnh không hợp lệ", "Máy chủ chỉ nhận ảnh JPG/PNG/WEBP dưới 5MB.");
      } else if (e instanceof ApiError && e.status === 502) {
        noti(
          "Máy chủ ảnh đang lỗi",
          "Không đẩy được ảnh lên kho lưu trữ. Thử lại sau ít phút.",
        );
      } else if (e instanceof TypeError) {
        noti(
          "Không kết nối được máy chủ ảnh",
          "Điện thoại không mở được MinIO (kiểm tra cùng Wi-Fi và API đã restart sau khi cập nhật).",
        );
      } else if ((e as { s3Status?: number } | null)?.s3Status === 403) {
        noti(
          "Máy chủ từ chối upload",
          "Link upload hết hạn hoặc bucket chưa cho phép ghi. Restart API rồi thử lại.",
        );
      } else {
        noti("Lỗi", "Không tải được ảnh. Kiểm tra mạng rồi thử lại.");
      }
    },
  });

  const pickPhotoSource = () => {
    if (upload.isPending) return;
    if (!requireLogin(() => navigation.navigate("Login"), "thêm ảnh")) return;
    useNotiDialog.getState().show({
      title: "Thêm ảnh",
      body: "Chọn nguồn ảnh",
      actions: [
        { label: "Chụp ảnh", onPress: () => upload.mutate("camera") },
        { label: "Chọn từ thư viện", onPress: () => upload.mutate("library") },
        { label: "Hủy", style: "cancel" },
      ],
    });
  };

  const attachReviewPhoto = async (source: "camera" | "library") => {
    if (reviewPhotos.length >= 3) {
      noti("Tối đa 3 ảnh", "Mỗi đánh giá đính kèm tối đa 3 ảnh.");
      return;
    }
    const asset = await pickImageAsset(source);
    if (!asset) return;
    const contentType = asset.mimeType ?? "image/jpeg";
    if (!checkImageType(contentType)) return;
    setReviewPhotos((p) => [...p, { uri: asset.uri, mimeType: contentType }]);
  };

  const submitReview = useMutation({
    mutationFn: async () => {
      await ensureToken();
      const res = await toiletApi.addReview(id, {
        rating: stars,
        comment: sanitizeText(comment, 2000) || undefined,
      });
      // Gửi đánh giá xong thì tải ảnh đính kèm lên, gắn vào review này.
      let failedPhotos = 0;
      for (const ph of reviewPhotos) {
        try {
          await toiletApi.uploadPhoto(id, ph.uri, ph.mimeType, res.id);
        } catch {
          failedPhotos += 1;
        }
      }
      return { res, failedPhotos, photoCount: reviewPhotos.length };
    },
    onSuccess: ({ failedPhotos, photoCount }) => {
      setComment("");
      setReviewPhotos([]);
      qc.invalidateQueries({ queryKey: ["reviews", id] });
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      qc.invalidateQueries({ queryKey: ["photos", id] });
      useHistory
        .getState()
        .log(
          "review",
          `Đánh giá ${stars}★ ${t.name ?? "Nhà vệ sinh công cộng"}`,
          sanitizeText(comment, 2000) || null,
          id,
        );
      if (photoCount > 0 && failedPhotos > 0) {
        noti(
          "Đã gửi đánh giá ✨",
          `Cảm ơn bạn! Đánh giá đã lưu, nhưng ${failedPhotos}/${photoCount} ảnh tải lên thất bại.`,
        );
      } else {
        noti("🎉 Cảm ơn bạn!", "Đánh giá của bạn giúp cộng đồng tìm được WC sạch hơn.");
      }
    },
    onError: (e) => {
      if (e instanceof ApiError && (e.status === 422 || e.status === 400)) {
        noti(
          "Đánh giá chưa hợp lệ",
          "Hãy chọn số sao (1–5) và viết nội dung dưới 2000 ký tự.",
        );
      } else {
        noti("Lỗi", "Không gửi được đánh giá. Thử lại sau.");
      }
    },
  });

  useEffect(() => {
    const lat = detail.data?.location.latitude;
    const lng = detail.data?.location.longitude;
    if (lat != null && lng != null) {
      setNavigateUrl(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`);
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
    ["Vòi sen", t.features.shower],
  ];
  const priceLabel =
    t.is_free === true ? "Miễn phí" : t.is_free === false ? "Có phí" : "Chưa rõ";
  const genderLabel =
    t.gender === "male"
      ? "Nam"
      : t.gender === "female"
        ? "Nữ"
        : t.gender === "unisex"
          ? "Unisex"
          : "Chưa rõ";

  const dLat = t.location.latitude;
  const dLng = t.location.longitude;
  const hasCoords = dLat != null && dLng != null;

  return (
    <View style={[styles.root, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      {/* Pen Map area h255 */}
      <View style={styles.mapArea}>
        {hasCoords ? (
          <MapView
            style={styles.map}
            provider={PROVIDER_GOOGLE}
            customMapStyle={kawaiiMapStyle}
            initialRegion={{
              latitude: dLat!,
              longitude: dLng!,
              latitudeDelta: 0.012,
              longitudeDelta: 0.012,
            }}
          >
            <Marker coordinate={{ latitude: dLat!, longitude: dLng! }}>
              {/* pinPad chứa mái pinCap nhô lên (top -5): tràn bound đo
                  là Android cắt nóc marker trên bản release. */}
              <View style={styles.pinPad}>
                <View style={styles.pin}>
                  <View
                    style={[
                      styles.pinCap,
                      {
                        backgroundColor: statusColor({
                          open_now: t.open_now,
                          verification_status: t.verification.status,
                        }),
                      },
                    ]}
                  />
                  <MarkerGlyph kind={t.toilet_type} size={26} />
                </View>
              </View>
            </Marker>
          </MapView>
        ) : (
          <View style={styles.mapFallback}>
            <ToiletGlyph size={48} />
            <Text style={styles.mapFallbackTitle}>Chưa có vị trí</Text>
            <Text style={styles.mapFallbackDesc}>
              {t.address ?? "Địa điểm này chưa có tọa độ nên không vẽ bản đồ được."}
            </Text>
          </View>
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
          <BackButton onPress={() => navigation.goBack()} />
          <View style={styles.headerSpacer} />
          <TouchableOpacity
            onPress={() => {
              if (
                !requireLogin(
                  () => navigation.navigate("Login"),
                  "lưu địa điểm yêu thích",
                )
              )
                return;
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
              });
            }}
            hitSlop={12}
            style={styles.mapBtn}
          >
            <Text style={[styles.heart, hasFav && styles.heartOn]}>
              {hasFav ? "♥︎" : "♡︎"}
            </Text>
          </TouchableOpacity>
        </View>
        {/* Trạng thái nổi trên map: mở/đóng + điểm sao, nhìn là biết. */}
        <View style={styles.statusPill}>
          <Text style={[styles.statusDot, t.open_now ? styles.open : styles.unknown]}>
            ●
          </Text>
          <Text style={styles.statusPillText}>{openLabel(t.open_now)}</Text>
          <View style={styles.statusDiv} />
          <Text style={styles.statusStar}>
            ★ {t.rating != null ? t.rating.toFixed(1) : "Mới"}
          </Text>
        </View>
      </View>

      {/* Pen Bottom sheet: pad18 gap12, radius 22 top, overlaps map */}
      <ScrollView
        style={styles.sheet}
        contentContainerStyle={[
          styles.sheetPad,
          {
            paddingBottom: 20,
            paddingLeft: 18 + insets.left,
            paddingRight: 18 + insets.right,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Pen bottom-sheet: handle + name 18/700 + address 11 muted */}
        <View style={styles.handle} />
        <View style={styles.nameRow}>
          <PlaceGlyph kind={t.toilet_type} size={28} />
          <Text style={styles.name}>{t.name ?? "Nhà vệ sinh công cộng"}</Text>
        </View>
        <Text style={styles.typeLabel}>{placeIcon.label}</Text>
        <Text style={styles.address}>{t.address ?? "Chưa cập nhật địa chỉ"}</Text>
        <View style={styles.ratingRow}>
          <Text style={styles.rating}>
            {t.rating != null
              ? `★ ${t.rating.toFixed(1)} (${t.review_count} đánh giá)`
              : "★ Mới · chưa có đánh giá"}
          </Text>
          <Text style={[styles.status, t.open_now ? styles.open : styles.unknown]}>
            ● {openLabel(t.open_now)}
          </Text>
        </View>

        {/* Tổng quan: render cột content, đặt ngay dưới tên/địa chỉ. */}
        <View style={styles.overview}>
          <Text style={styles.overviewTitle}>Tổng quan</Text>
          {t.content ? (
            <Text style={styles.overviewText}>{t.content}</Text>
          ) : describe.isPending ? (
            <View style={styles.overviewLoading}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.overviewText}>Đang kiểm tra thông tin...</Text>
            </View>
          ) : describe.isError ? (
            <View style={styles.overviewError}>
              <Text style={styles.overviewText}>Không tìm thấy thông tin</Text>
              <TouchableOpacity onPress={() => describe.mutate()} hitSlop={12}>
                <Text style={styles.overviewRetry}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Text style={styles.overviewText}>
              {`${priceLabel} · ${genderLabel} · ${placeIcon.label}`}
            </Text>
          )}
        </View>

        {/* Pen photos strip h100 r12 */}
        {(photos.data?.items ?? []).length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.photoStrip}
          >
            {(photos.data?.items ?? []).map((p, i) => (
              <TouchableOpacity
                key={p.id}
                activeOpacity={0.85}
                onPress={() =>
                  setLightbox({
                    urls: (photos.data?.items ?? []).map((x) => x.url),
                    index: i,
                  })
                }
                accessibilityLabel="Phóng to ảnh"
              >
                <CachedImage
                  source={{ uri: thumbUrl(p.url) }}
                  style={styles.photoThumb}
                />
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : (
          <View style={styles.photoPlaceholder}>
            <Text style={styles.photoPlaceholderText}>
              {fetchImages.isPending ? "Đang tìm ảnh liên quan..." : "Chưa có ảnh"}
            </Text>
          </View>
        )}
        <TouchableOpacity onPress={pickPhotoSource} style={styles.addPhoto}>
          <Text style={styles.addPhotoText}>
            {upload.isPending ? "Đang tải..." : "+ Thêm ảnh"}
          </Text>
        </TouchableOpacity>

        {/* Tiện ích: render đủ 5 mục kể cả phủ định (✓ có / — không /
            ? chưa rõ) để user phân biệt "không có" với "thiếu data". */}
        <View style={styles.feats}>
          {feats.map(([label, v]) => (
            <Text
              key={label}
              style={[
                styles.amenity,
                v === true && styles.amenityOn,
                v === false && styles.amenityOff,
              ]}
            >
              {v === true ? "✓ " : v === false ? "— " : "? "}
              {label}
            </Text>
          ))}
        </View>
        {/* Thông tin chi tiết: giá / giới tính / loại / giờ mở cửa. */}
        <Text style={styles.sectionTitle}>Thông tin</Text>
        <Card>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>💰 Giá</Text>
            <Text style={styles.infoVal}>{priceLabel}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>🚻 Giới tính</Text>
            <Text style={styles.infoVal}>{genderLabel}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>🏬 Loại</Text>
            <Text style={styles.infoVal} numberOfLines={1}>
              {placeIcon.label}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>🕐 Giờ mở cửa</Text>
            <Text style={styles.infoVal} numberOfLines={1}>
              {t.opening_hours ?? "Chưa rõ"}
            </Text>
          </View>
          <View style={[styles.infoRow, styles.infoRowLast]}>
            <Text style={styles.infoKey}>✅ Xác minh</Text>
            <Text style={styles.infoVal} numberOfLines={1}>
              {verificationLabel(t.verification.status)}
              {t.verification.last_verified_at
                ? ` · ${timeAgo(t.verification.last_verified_at)}`
                : ""}
            </Text>
          </View>
        </Card>

        {/* Reviews */}
        <Text style={styles.sectionTitle}>
          Đánh giá{reviews.data ? ` (${reviews.data.total})` : ""}
        </Text>
        {/* Form đánh giá: nền tint teal để tách khỏi review của người khác. */}
        <View style={styles.formCard}>
          <Text style={styles.formLabel}>WC này thế nào với bạn? 💬</Text>
          <View style={styles.starRow}>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity
                key={s}
                onPress={() => setStars(s)}
                hitSlop={10}
                accessibilityLabel={`Chấm ${s} sao`}
              >
                <Text style={[styles.star, s <= stars && styles.starOn]}>★</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.rateLabel}>{RATING_LABELS[stars]}</Text>
          <TextInput
            style={styles.commentInput}
            placeholder="Chia sẻ trải nghiệm: sạch sẽ? có vòi xịt? mất phí?"
            placeholderTextColor={colors.muted}
            multiline
            value={comment}
            onChangeText={setComment}
            // Gate login ngay khi focus: user gõ xong mới bị chặn thì mất draft.
            onFocus={() => {
              requireLogin(() => navigation.navigate("Login"), "gửi đánh giá");
            }}
            maxLength={2000}
          />
          {/* Ảnh đính kèm theo đánh giá (tối đa 3). */}
          {reviewPhotos.length > 0 ? (
            <View style={styles.attachRow}>
              {reviewPhotos.map((ph, i) => (
                <View key={`${ph.uri}-${i}`} style={styles.attachWrap}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() =>
                      setLightbox({
                        urls: reviewPhotos.map((x) => x.uri),
                        index: i,
                      })
                    }
                    accessibilityLabel="Phóng to ảnh"
                  >
                    <CachedImage source={{ uri: ph.uri }} style={styles.attachThumb} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setReviewPhotos((p) => p.filter((_, j) => j !== i))}
                    hitSlop={12}
                    style={styles.attachX}
                    accessibilityLabel="Xóa ảnh này"
                  >
                    <XMark size={12} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.attachBtns}>
            <TouchableOpacity
              onPress={() => attachReviewPhoto("camera")}
              activeOpacity={0.8}
              style={styles.attachBtn}
            >
              <Text style={styles.attachBtnText}>📷 Chụp ảnh</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => attachReviewPhoto("library")}
              activeOpacity={0.8}
              style={[styles.attachBtn, styles.attachBtnGhost]}
            >
              <Text style={styles.attachBtnGhostText}>🖼 Thư viện</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={[styles.submitBtn, submitReview.isPending && styles.submitBtnDisabled]}
            onPress={() => {
              if (submitReview.isPending) return;
              if (!requireLogin(() => navigation.navigate("Login"), "gửi đánh giá"))
                return;
              submitReview.mutate();
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.submitText}>
              {submitReview.isPending ? "Đang gửi..." : `Gửi đánh giá ${stars}★`}
            </Text>
          </TouchableOpacity>
        </View>
        {reviews.isLoading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : reviews.isError ? (
          <TouchableOpacity
            onPress={() => reviews.refetch()}
            hitSlop={12}
            style={styles.retryBox}
          >
            <Text style={styles.retry}>Không tải được đánh giá. Thử lại</Text>
          </TouchableOpacity>
        ) : (reviews.data?.items ?? []).length === 0 ? (
          <View style={styles.stateMini}>
            <Text style={styles.stateMiniText}>
              Chưa có đánh giá nào — hãy là người đầu tiên nhé! ✨
            </Text>
          </View>
        ) : (
          (reviews.data?.items ?? []).map((r) => {
            const displayName = r.user?.name || r.user?.email?.split("@")[0] || "Khách";
            const avatarBg = avatarTile(displayName);
            return (
              <Card key={r.id}>
                <View style={styles.reviewHead}>
                  <View style={[styles.reviewAvatar, { backgroundColor: avatarBg }]}>
                    <Text style={styles.reviewAvatarText}>
                      {displayName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.reviewWho}>
                    <Text style={styles.reviewName} numberOfLines={1}>
                      {displayName}
                    </Text>
                    <Text style={styles.reviewDate}>
                      {r.created_at ? timeAgo(r.created_at) : "mới đây"}
                    </Text>
                  </View>
                  <View style={styles.reviewRatingPill}>
                    <Text style={styles.reviewStars}>
                      ★ {Math.max(1, Math.min(5, r.rating))}
                    </Text>
                  </View>
                </View>
                {r.cleanliness != null && (
                  <Text style={styles.cleanPill}>🧼 Sạch sẽ {r.cleanliness}/5</Text>
                )}
                {r.comment ? (
                  <Text style={styles.line} selectable>
                    {r.comment}
                  </Text>
                ) : null}
                {(r.photos ?? []).length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.reviewPhotoStrip}
                  >
                    {(r.photos ?? []).map((p, i) => (
                      <TouchableOpacity
                        key={p.id}
                        activeOpacity={0.85}
                        onPress={() =>
                          setLightbox({
                            urls: (r.photos ?? []).map((x) => x.url),
                            index: i,
                          })
                        }
                        accessibilityLabel="Phóng to ảnh"
                      >
                        <CachedImage
                          source={{ uri: thumbUrl(p.url) }}
                          style={styles.reviewPhotoThumb}
                        />
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                ) : null}
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Lightbox phóng to ảnh: full-res + pinch-zoom + chuyển ảnh. */}
      <PhotoLightbox
        visible={lightbox != null}
        urls={lightbox?.urls ?? []}
        index={lightbox?.index ?? 0}
        onClose={() => setLightbox(null)}
      />

      {/* Sticky CTA thumb-zone: luôn với tới được, khỏi cuộn tìm. */}
      <View
        style={[
          styles.footer,
          {
            paddingBottom: 12 + insets.bottom,
            paddingLeft: 20 + insets.left,
            paddingRight: 20 + insets.right,
          },
        ]}
      >
        <View style={styles.footerMain}>
          <PillButton
            title="🚶 Chỉ đường tới đây"
            onPress={() => navigation.navigate("Directions", { id })}
          />
        </View>
        {navigateUrl && (
          <PillButton
            title="Google Maps ↗"
            variant="secondary"
            size="sm"
            onPress={() => Linking.openURL(navigateUrl)}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  // Kawaii Map area: h280 full-bleed với sheet bo 28 tràn lên trên.
  mapArea: { height: 280, backgroundColor: "#D8EFF0" },
  map: { flex: 1 },
  mapFallback: {
    flex: 1,
    backgroundColor: "#D8EFF0",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.xl,
  },
  mapFallbackTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  mapFallbackDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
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
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  pinPad: { paddingTop: 19, paddingHorizontal: 12, paddingBottom: 12, alignItems: "center" },
  pin: {
    width: 52,
    height: 52,
    borderRadius: 19,
    backgroundColor: "#DFF6F4",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    // shadowColor: "#087F83",
    // shadowOpacity: 0.25,
    // shadowRadius: 10,
    // shadowOffset: { width: 0, height: 5 },
    // Trong <Marker>: bỏ elevation trên Android để khỏi cắt bitmap.
    elevation: Platform.OS === "android" ? 0 : 6,
  },
  pinCap: {
    position: "absolute",
    top: -5,
    width: 28,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  // Trạng thái nổi cuối map (trên mép sheet tràn 24px): pill trắng
  // viền sticker + bóng teal, cùng họ marker.
  statusPill: {
    position: "absolute",
    bottom: 36,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    // shadowColor: "#087F83",
    // shadowOpacity: 0.2,
    // shadowRadius: 12,
    // shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  statusDot: { fontSize: 12 },
  statusPillText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  statusDiv: { width: 1, height: 16, backgroundColor: "#D9ECEA" },
  statusStar: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.amber,
  },
  // Sticky CTA thumb-zone: thanh trắng viền aqua ôm đáy màn hình.
  footer: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#D9ECEA",
    paddingTop: 12,
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -6 },
    elevation: 8,
  },
  footerMain: { flex: 1, minWidth: 0 },
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -24,
    minWidth: 0,
  },
  sheetPad: { padding: 20, gap: 16, flexGrow: 1, minWidth: 0 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  retry: {
    color: colors.primary,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
    marginTop: spacing.sm,
  },
  retryBox: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  sectionTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  // Form đánh giá: tint aqua + viền teal để tách khỏi review người khác.
  formCard: {
    backgroundColor: "#F4FCFB",
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.3)",
    borderRadius: 20,
    padding: spacing.lg,
    minWidth: 0,
    flexShrink: 1,
    shadowColor: "#087F83",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  formLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  starRow: { flexDirection: "row", gap: 8, marginTop: spacing.sm },
  star: { fontSize: 36, lineHeight: 40, color: "#D9ECEA" },
  starOn: { color: colors.star },
  // Nhãn cảm xúc theo sao đã chọn.
  rateLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
    marginBottom: spacing.sm,
  },
  commentInput: {
    includeFontPadding: false,
    borderWidth: 1,
    borderColor: "#D9ECEA",
    backgroundColor: "#F4FCFB",
    borderRadius: 16,
    padding: spacing.lg,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.ink,
    minHeight: 76,
    textAlignVertical: "top",
    marginBottom: spacing.sm,
  },
  submitBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: "#ffffff",
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  attachRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  attachWrap: { position: "relative" },
  attachThumb: { width: 72, height: 72, borderRadius: 16 },
  attachX: {
    position: "absolute",
    top: -8,
    right: -8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  attachBtns: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  attachBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#D9ECEA",
    backgroundColor: "#F4FCFB",
    borderRadius: 999,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  attachBtnText: {
    color: colors.primary,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  attachBtnGhost: { backgroundColor: colors.canvas },
  attachBtnGhostText: {
    color: colors.ink,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    fontSize: 12,
  },
  // Hộp mời đánh giá đầu tiên: empty state thành cơ hội (Peak-End).
  stateMini: {
    backgroundColor: "#F4FCFB",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    borderRadius: 16,
    padding: 16,
    alignItems: "center",
  },
  stateMiniText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  reviewRating: { fontSize: 12, color: colors.star, marginBottom: 4 },
  reviewHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  reviewAvatar: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.chip,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    shadowColor: "#087F83",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  reviewAvatarText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  reviewWho: { flex: 1, minWidth: 0, gap: 2 },
  reviewName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  reviewDate: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.body,
    fontFamily: fonts.regular,
  },
  // Điểm sao dạng pill hổ phách: nổi bật, dễ quét hơn text trơn.
  reviewRatingPill: {
    backgroundColor: colors.amberBg,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexShrink: 0,
  },
  reviewStars: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.amber,
  },
  // Điểm sạch sẽ riêng (nếu có): pill sky tách khỏi sao tổng.
  cleanPill: {
    alignSelf: "flex-start",
    backgroundColor: "#DBF1FD",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: "#0369A1",
    overflow: "hidden",
  },
  reviewPhotoStrip: { gap: spacing.sm, marginTop: spacing.sm },
  reviewPhotoThumb: { width: 128, height: 88, borderRadius: 16 },
  header: { flexDirection: "row", alignItems: "center" },
  headerSpacer: { flex: 1 },
  heart: { fontSize: 20, color: colors.muted },
  heartOn: { color: colors.danger },
  // Kawaii handle: căn giữa, aqua pill 48x5.
  handle: {
    width: 48,
    height: 5,
    borderRadius: 99,
    backgroundColor: "#BFEDEA",
    alignSelf: "center",
  },
  name: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  // Hàng tên: glyph Kawaii + tên (thay emoji text lệch nền tảng).
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minWidth: 0,
  },
  // Hàng tên: pill loại nền trắng viền aqua để tách khỏi pill tiện ích.
  typeLabel: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  address: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    fontFamily: fonts.regular,
    flexShrink: 1,
    minWidth: 0,
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    minWidth: 0,
  },
  rating: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.amber,
    fontFamily: fonts.bold,
    backgroundColor: colors.amberBg,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    overflow: "hidden",
  },
  status: { fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold },
  photoPlaceholder: {
    height: 120,
    borderRadius: 20,
    backgroundColor: "#EFF8F7",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    alignItems: "center",
    justifyContent: "center",
  },
  photoPlaceholderText: {
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
  },
  open: { color: colors.ok },
  unknown: { color: colors.muted },
  line: { fontSize: 14, lineHeight: 20, color: colors.ink, marginBottom: spacing.xs },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  infoRowLast: { borderBottomWidth: 0 },
  infoKey: {
    width: 90,
    flexShrink: 0,
    fontSize: 12,
    color: colors.muted,
    fontFamily: fonts.regular,
  },
  infoVal: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  overview: {
    backgroundColor: "#EFF8F7",
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.2)",
    borderRadius: 20,
    padding: spacing.lg,
    gap: 8,
  },
  overviewTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  overviewText: {
    fontSize: 14,
    color: colors.body,
    fontFamily: fonts.regular,
    lineHeight: 20,
  },
  overviewLoading: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  overviewError: { gap: 4 },
  overviewRetry: {
    fontSize: 12,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  // Kawaii amenities: pastel pills thay cho text trơn.
  feats: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 8,
    rowGap: 8,
    minWidth: 0,
  },
  amenity: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    overflow: "hidden",
    flexShrink: 1,
  },
  amenityOn: {
    color: colors.primaryDark,
    backgroundColor: colors.chip,
    borderColor: "rgba(25,184,176,0.3)",
  },
  amenityOff: {
    color: colors.muted,
    backgroundColor: colors.canvas,
    borderColor: colors.line,
  },
  addPhoto: {
    borderWidth: 2,
    borderColor: "rgba(25,184,176,0.3)",
    borderStyle: "dashed",
    borderRadius: 20,
    padding: spacing.lg,
    alignItems: "center",
    backgroundColor: "#F4FCFB",
  },
  addPhotoText: {
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  photoStrip: { gap: spacing.sm },
  photoThumb: { width: 160, height: 112, borderRadius: 20 },
});
