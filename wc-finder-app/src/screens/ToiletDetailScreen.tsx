import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Camera,
  MapView,
  PointAnnotation,
  type PointAnnotationRef,
} from "@maplibre/maplibre-react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Card, PopHeart } from "../components/ui";
import { ArtButton } from "../components/ArtButton";
import { BUTTON_ART, type ButtonArtName } from "../assets/buttonArtSource";
import { PhotoLightbox } from "../components/PhotoLightbox";
import { ReviewDiscussionModal } from "../components/ReviewDiscussionModal";
import { BackButton, XMark } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { ArtTile } from "../components/ArtTile";
import { MarkerGlyph } from "../components/markerArt";
import { ONBOARD_ART_1 } from "../assets/slideArtSource";
import { CachedImage } from "../components/CachedImage";
import type { RootStackParamList } from "../navigation/types";
import type { ReportType, ReviewItem } from "../types";
import { ApiError } from "../services/api";
import { ensureToken } from "../services/session";
import { toiletApi } from "../services/toilets";
import {
  compressImageAsync,
  fileSizeAsync,
  MAX_UPLOAD_BYTES,
} from "../utils/compressImage";
import { ensureCameraPermission } from "../utils/permissions";
import { sanitizeText } from "../utils/validation";
import { thumbUrl } from "../utils/image";
import { avatarTile } from "../utils/avatar";
import { useConnectivity } from "../stores/connectivity";
import { useFavorites } from "../stores/favorites";
import { useHistory } from "../stores/history";
import { detailFromNearby, useOffline } from "../stores/offline";
import { useNotiDialog } from "../stores/dialog";
import { requireLogin } from "../utils/requireAuth";
import { noti } from "../utils/noti";
import { colors, fonts, outline, spacing } from "../theme";
import { GoongMapFallback } from "../components/GoongMapFallback";
import { MapLoadOverlay } from "../components/MapLoadOverlay";
import {
  MAP_DETAIL_ZOOM,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
} from "../utils/goongMap";
import { useGoongMapStyle } from "../hooks/useGoongMapStyle";
import {
  displayPlaceName,
  openLabel,
  statusColor,
  timeAgo,
  verificationLabel,
} from "../utils/format";
import { getPlaceIcon } from "../utils/placeIcon";

type Props = NativeStackScreenProps<RootStackParamList, "Detail">;

// Nhãn cảm xúc theo sao: feedback tức thì, user thấy được "giọng" đánh giá.
const RATING_LABELS = [
  "Chạm vào sao để chấm điểm",
  "Tệ quá, cần cải thiện",
  "Chưa ổn lắm",
  "Tạm được",
  "Sạch sẽ, ưng ý",
  "Tuyệt vời, rất đáng ghé!",
];

// Nút gửi đánh giá đổi ảnh theo số sao đang chọn (0 = chưa chọn).
const REVIEW_ART: ButtonArtName[] = [
  "detailReview0",
  "detailReview1",
  "detailReview2",
  "detailReview3",
  "detailReview4",
  "detailReview5",
];

// Nguồn dữ liệu rating nhập sẵn (khi chưa có đánh giá cộng đồng).
const SOURCE_LABELS: Record<string, string> = {
  GOOGLE_MAPS: "Google Maps",
  OSM: "OpenStreetMap",
  WCWAY: "WCWay",
};

const REPORT_OPTIONS: { type: ReportType; label: string }[] = [
  { type: "CLOSED", label: "WC đã đóng" },
  { type: "WRONG_LOCATION", label: "Sai vị trí" },
  { type: "WRONG_INFORMATION", label: "Sai thông tin" },
  { type: "NO_TOILET", label: "Không có WC" },
  { type: "DIRTY", label: "Không sạch sẽ" },
  { type: "NOT_ACCESSIBLE", label: "Không tiếp cận được" },
  { type: "DUPLICATE", label: "Trùng địa điểm" },
  { type: "OTHER", label: "Khác" },
];

function formatDay(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function normalizeVisitedAt(d: Date): Date {
  // Giữ ngày theo múi giờ địa phương (buổi trưa) và không gửi thời điểm tương lai.
  const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
  const now = new Date();
  return noon.getTime() > now.getTime() ? now : noon;
}

export function ToiletDetailScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const [stars, setStars] = useState(0);
  const [cleanliness, setCleanliness] = useState<number | null>(null);
  const [visitedAt, setVisitedAt] = useState<Date | null>(null);
  const [showVisitedPicker, setShowVisitedPicker] = useState(false);
  const [comment, setComment] = useState("");
  const [reportType, setReportType] = useState<ReportType | null>(null);
  const [reportComment, setReportComment] = useState("");
  const [verifiedByMe, setVerifiedByMe] = useState(false);
  // Lightbox phóng to ảnh: chạm thumbnail để xem full-res + pinch-zoom.
  const [lightbox, setLightbox] = useState<{
    urls: string[];
    index: number;
  } | null>(null);
  // Thảo luận đang mở trong modal chi tiết (null = đóng).
  const [discussion, setDiscussion] = useState<ReviewItem | null>(null);
  // Ảnh đính kèm khi gửi đánh giá (tối đa 3, chụp hoặc từ thư viện).
  const [reviewPhotos, setReviewPhotos] = useState<{ uri: string; mimeType: string }[]>(
    [],
  );
  const qc = useQueryClient();
  const hasFav = useFavorites((s) => s.has(id));
  const toggleFav = useFavorites((s) => s.toggle);
  const online = useConnectivity((s) => s.online);
  const cachedDetail = useOffline((s) => s.details[id]?.data ?? null);
  const cachedNearby = useOffline((s) => s.toilets[id] ?? null);
  const fallbackDetail = useMemo(
    () =>
      cachedDetail ?? (cachedNearby ? detailFromNearby(cachedNearby) : null),
    [cachedDetail, cachedNearby],
  );
  const detail = useQuery({
    queryKey: ["toilet", id],
    queryFn: () => toiletApi.detail(id),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    enabled: online || !fallbackDetail,
  });
  useEffect(() => {
    if (detail.data) useOffline.getState().cacheDetail(detail.data);
  }, [detail.data]);
  // MLRN chỉ đọc defaultSettings một lần lúc Camera mount; giữ tham chiếu ổn
  // định để memo của Camera không vỡ khi màn re-render (xem HomeScreen).
  const camLat =
    detail.data?.location.latitude ?? fallbackDetail?.location.latitude;
  const camLng =
    detail.data?.location.longitude ?? fallbackDetail?.location.longitude;
  const cameraDefaultSettings = useMemo(
    () =>
      camLat != null && camLng != null
        ? {
            centerCoordinate: [camLng, camLat],
            zoomLevel: MAP_DETAIL_ZOOM,
          }
        : undefined,
    [camLat, camLng],
  );
  const detailPinRef = useRef<PointAnnotationRef>(null);
  // Marker chờ bản đồ load xong mới mount (giống Home) để bitmap annotation
  // chụp đủ lớp ngay từ đầu.
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapEpoch, setMapEpoch] = useState(0);
  const { enabled: mapConfigured, style: goongMapStyle, failed: goongStyleFailed, retry: retryGoongStyle } = useGoongMapStyle();
  //Ảnh + đánh giá chạy song song với detail thay vì nối tiếp theo detail.isSuccess.
  const photos = useQuery({
    queryKey: ["photos", id],
    queryFn: () => toiletApi.photos(id),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    enabled: online,
  });
  // Phân trang đánh giá: BE mới trả total thật + nhận offset. BE cũ trả
  // total = độ dài trang nên loaded < total luôn sai → không hiện nút,
  // hành vi trước deploy vẫn như cũ (chỉ 20 đầu).
  const reviews = useInfiniteQuery({
    queryKey: ["reviews", id],
    queryFn: ({ pageParam }) =>
      toiletApi.listReviews(id, { limit: 20, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
    staleTime: 30_000,
    enabled: online,
  });
  // Ảnh chỉ đến từ đóng góp của người dùng.
  // Mở camera / thư viện của thiết bị, nén về JPEG rồi trả về
  // {uri, mimeType} (null nếu hủy). Nén giúp ảnh 3-8MB còn vài trăm KB
  // và convert HEIC iPhone sang JPEG mà BE nhận được.
  const pickImageAsset = async (source: "camera" | "library") => {
    const raw = await (async () => {
      if (source === "camera") {
        if (!(await ensureCameraPermission())) return null;
        const shot = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.8,
          allowsEditing: false,
        });
        if (shot.canceled || !shot.assets[0]) return null;
        return shot.assets[0];
      }
      // Photo Picker / PHPicker của hệ thống không cần quyền thư viện ảnh.
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
        allowsEditing: false,
      });
      if (picked.canceled || !picked.assets[0]) return null;
      return picked.assets[0];
    })();
    if (!raw) return null;
    const out = await compressImageAsync(raw.uri, raw.width, raw.height, {
      sourceMimeType: raw.mimeType,
    });
    const size = await fileSizeAsync(out.uri);
    if (size != null && size > MAX_UPLOAD_BYTES) {
      noti("Ảnh quá lớn", "Ảnh sau khi nén vẫn trên 5MB. Chọn ảnh khác nhé.");
      return null;
    }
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
      qc.invalidateQueries({ queryKey: ["me-stats"] });
      noti("Đã tải ảnh lên");
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 501) {
        noti(
          "Máy chủ ảnh chưa sẵn sàng",
          "Tính năng tải ảnh đang bảo trì. Thử lại sau ít phút nhé.",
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
          "Kiểm tra mạng rồi thử lại nhé.",
        );
      } else if ((e as { s3Status?: number } | null)?.s3Status === 403) {
        noti(
          "Máy chủ từ chối upload",
          "Phiên tải ảnh đã hết hạn. Thử tải lại ảnh nhé.",
        );
      } else {
        noti("Lỗi", "Không tải được ảnh. Kiểm tra mạng rồi thử lại.");
      }
    },
  });

  const showPhotoSourceDialog = () => {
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

  const pickPhotoSource = () => {
    if (upload.isPending) return;
    if (!useConnectivity.getState().online) {
      noti("Đang ngoại tuyến", "Cần kết nối mạng để thêm ảnh.");
      return;
    }
    if (
      !requireLogin(
        () => navigation.navigate("Login"),
        "thêm ảnh",
        showPhotoSourceDialog,
      )
    )
      return;
    showPhotoSourceDialog();
  };

  const attachReviewPhoto = async (source: "camera" | "library") => {
    if (reviewPhotos.length >= 3) {
      noti("Tối đa 3 ảnh", "Mỗi đánh giá đính kèm tối đa 3 ảnh.");
      return;
    }
    if (!useConnectivity.getState().online) {
      noti("Đang ngoại tuyến", "Cần kết nối mạng để thêm ảnh.");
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
        cleanliness: cleanliness ?? undefined,
        comment: sanitizeText(comment, 2000) || undefined,
        visited_at: visitedAt ? visitedAt.toISOString() : undefined,
      });
      // Gửi đánh giá xong thì tải ảnh đính kèm lên song song, gắn vào review này.
      const results = await Promise.allSettled(
        reviewPhotos.map((ph) =>
          toiletApi.uploadPhoto(id, ph.uri, ph.mimeType, res.id),
        ),
      );
      const failedPhotos = results.filter((r) => r.status === "rejected").length;
      return { res, failedPhotos, photoCount: reviewPhotos.length };
    },
    onSuccess: ({ failedPhotos, photoCount }) => {
      setComment("");
      setCleanliness(null);
      setVisitedAt(null);
      setShowVisitedPicker(false);
      setReviewPhotos([]);
      setStars(0);
      qc.invalidateQueries({ queryKey: ["reviews", id] });
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      qc.invalidateQueries({ queryKey: ["photos", id] });
      qc.invalidateQueries({ queryKey: ["me-stats"] });
      useHistory
        .getState()
        .log(
          "review",
          `Đánh giá ${stars}★ ${displayPlaceName(t.name)}`,
          sanitizeText(comment, 2000) || null,
          id,
        );
      if (photoCount > 0 && failedPhotos > 0) {
        noti(
          "Đã gửi đánh giá",
          `Cảm ơn bạn! Đánh giá đã lưu, nhưng ${failedPhotos}/${photoCount} ảnh tải lên thất bại.`,
        );
      } else {
        noti("Cảm ơn bạn!", "Đánh giá của bạn giúp cộng đồng tìm được WC sạch hơn.");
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

  const submitReport = useMutation({
    mutationFn: async (type: ReportType) => {
      await ensureToken();
      return toiletApi.addReport(
        id,
        type,
        sanitizeText(reportComment, 2000) || undefined,
      );
    },
    onSuccess: (res) => {
      setReportType(null);
      setReportComment("");
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      qc.invalidateQueries({ queryKey: ["nearby"] });
      qc.invalidateQueries({ queryKey: ["reviews", id] });
      noti(
        "Đã gửi báo cáo",
        res.verification_status === "REPORTED"
          ? "Cảm ơn bạn! WC đã được đánh dấu để quản trị viên kiểm tra."
          : "Cảm ơn bạn! Báo cáo đã được ghi nhận.",
      );
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 401) {
        noti("Cần đăng nhập", "Đăng nhập để gửi báo cáo vấn đề.");
      } else if (e instanceof ApiError && (e.status === 422 || e.status === 400)) {
        noti(
          "Báo cáo chưa hợp lệ",
          "Chọn loại vấn đề và nhập mô tả dưới 2000 ký tự.",
        );
      } else {
        noti("Lỗi", "Không gửi được báo cáo. Thử lại sau.");
      }
    },
  });

  const submitVerify = useMutation({
    mutationFn: async () => {
      await ensureToken();
      return toiletApi.verify(id);
    },
    onSuccess: (res) => {
      setVerifiedByMe(true);
      qc.invalidateQueries({ queryKey: ["toilet", id] });
      qc.invalidateQueries({ queryKey: ["nearby"] });
      qc.invalidateQueries({ queryKey: ["me-stats"] });
      qc.invalidateQueries({ queryKey: ["leaderboard"] });
      if (res.already_verified) {
        noti(
          "Bạn đã xác minh địa điểm này",
          "Cảm ơn bạn! Mỗi người chỉ được tính điểm xác minh một lần cho mỗi địa điểm.",
        );
        return;
      }
      const parts: string[] = [];
      if (res.points_awarded > 0) parts.push(`+${res.points_awarded} điểm`);
      if (res.promoted) parts.push("địa điểm đã được cộng đồng xác minh");
      if (res.verifier_count > 0) parts.push(`${res.verifier_count} người đã xác minh`);
      noti(
        "Đã xác minh địa điểm",
        parts.length
          ? `Cảm ơn bạn! ${parts.join(" · ")}.`
          : "Cảm ơn bạn đã giúp cộng đồng tin tưởng hơn.",
      );
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 401) {
        noti(
          "Cần đăng nhập",
          "Đăng nhập để xác minh địa điểm và nhận điểm đóng góp.",
        );
      } else if (e instanceof ApiError && e.status === 409) {
        const body = e.body as { detail?: unknown } | null;
        const detail =
          typeof body?.detail === "string" && body.detail.trim()
            ? body.detail
            : "Bạn không thể tự xác minh địa điểm do mình thêm.";
        noti("Không thể tự xác minh", detail);
      } else if (e instanceof ApiError && e.status === 404) {
        noti("Không tìm thấy địa điểm", "Địa điểm này có thể đã bị xóa.");
      } else {
        noti("Lỗi", "Không gửi được xác minh. Kiểm tra mạng rồi thử lại.");
      }
    },
  });

  const openVerify = () => {
    if (submitVerify.isPending) return;
    if (!useConnectivity.getState().online) {
      noti("Đang ngoại tuyến", "Cần kết nối mạng để xác minh địa điểm.");
      return;
    }
    if (
      !requireLogin(
        () => navigation.navigate("Login"),
        "xác minh địa điểm",
        () => submitVerify.mutate(),
      )
    ) {
      return;
    }
    submitVerify.mutate();
  };

  const openDirections = () => {
    if (!useConnectivity.getState().online) {
      noti("Đang ngoại tuyến", "Cần kết nối mạng để mở chỉ đường.");
      return;
    }
    navigation.navigate("Directions", { id });
  };

  const t = detail.data ?? fallbackDetail;
  const usingCached = detail.data == null && fallbackDetail != null;
  const offlineView = !online || usingCached;

  if (detail.isLoading && !t) {
    return (
      <View
        style={[
          styles.stateRoot,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={styles.stateHeader}>
          <BackButton onPress={() => navigation.goBack()} />
          <Text style={styles.stateHeaderTitle}>Chi tiết WC</Text>
          <View style={styles.stateHeaderSide} />
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }
  if (!t) {
    return (
      <View
        style={[
          styles.stateRoot,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={styles.stateHeader}>
          <BackButton onPress={() => navigation.goBack()} />
          <Text style={styles.stateHeaderTitle}>Chi tiết WC</Text>
          <View style={styles.stateHeaderSide} />
        </View>
        <View style={styles.errorState}>
          <ArtTile source={ONBOARD_ART_1.source} size={84} radius={28} />
          <Text style={styles.errorTitle}>
            {online ? "Không tải được chi tiết" : "Chưa lưu WC này để xem ngoại tuyến"}
          </Text>
          <Text style={styles.errorDesc}>
            {online
              ? "Kiểm tra kết nối mạng rồi thử lại."
              : "Kết nối mạng để tải chi tiết, hoặc quay lại danh sách WC đã lưu trên máy."}
          </Text>
          {online ? (
            <ArtButton
              art="homeRetry"
              onPress={() => detail.refetch()}
              accessibilityLabel="Thử lại"
            />
          ) : (
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              hitSlop={12}
              style={styles.retryBox}
              accessibilityRole="button"
              accessibilityLabel="Quay lại danh sách WC đã lưu"
            >
              <Text style={styles.retry}>Quay lại danh sách WC đã lưu</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  const placeIcon = getPlaceIcon(t.toilet_type, t.name);
  const displayName = displayPlaceName(t.name);
  // Brand label trùng tên điểm (vd "Circle K") thì bỏ để khỏi lặp tiêu đề.
  const showTypeLabel =
    placeIcon.label.trim().toLowerCase() !== displayName.trim().toLowerCase();
  const feats: [string, boolean | null][] = [
    ["Miễn phí", t.is_free],
    ["Xe lăn", t.features.wheelchair],
    ["Chỗ thay tã", t.features.baby_changing],
    ["Vòi xịt", t.features.bidet],
    ["Vòi sen", t.features.shower],
  ];
  const priceLabel =
    t.is_free === true ? "Miễn phí" : t.is_free === false ? "Có phí" : "Chưa rõ";
  const genderValue = (t.gender ?? "").trim().toLowerCase();
  const genderLabel =
    genderValue === "male"
      ? "Nam"
      : genderValue === "female"
        ? "Nữ"
        : genderValue === "unisex"
          ? "Unisex"
          : "Chưa rõ";
  const ward = t.ward?.trim() || null;
  const landmarks = t.landmarks?.trim() || null;

  const dLat = t.location.latitude;
  const dLng = t.location.longitude;
  const hasCoords = dLat != null && dLng != null;

  const photoItems: { id: string; url: string }[] = photos.data
    ? photos.data.items
    : (t.photos ?? []).map((url, i) => ({
        id: `detail-photo-${i}`,
        url,
      }));
  const reviewItems = (reviews.data?.pages ?? []).flatMap((p) => p.items);
  const reviewTotal = reviews.data?.pages[0]?.total ?? 0;
  // BE tính lại rating từ review trong app mỗi khi có đánh giá mới; chưa có
  // review cộng đồng thì rating nhập sẵn đến từ nguồn dữ liệu gốc.
  const ratingFromCommunity =
    (reviews.data != null && reviewTotal > 0) ||
    t.source === "COMMUNITY";
  const ratingSource = ratingFromCommunity
    ? "cộng đồng Flushy"
    : (t.source ? SOURCE_LABELS[t.source] : undefined) ?? null;

  return (
    <View style={[styles.root, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      {/* Pen Map area h255 */}
      <View style={styles.mapArea}>
        {hasCoords ? (
          mapConfigured ? (
            goongMapStyle ? (
              <MapView
                key={`detail-map-${mapEpoch}`}
                style={styles.map}
                mapStyle={goongMapStyle}
              regionDidChangeDebounceTime={0}
              onDidFinishLoadingMap={() => {
                setMapReady(true);
                setMapFailed(false);
              }}
              onDidFailLoadingMap={() => setMapFailed(true)}
              zoomEnabled
              scrollEnabled
              pitchEnabled
              rotateEnabled
              attributionEnabled
              logoEnabled={false}
              compassEnabled={false}
            >
              <Camera
                defaultSettings={cameraDefaultSettings}
                minZoomLevel={MIN_MAP_ZOOM}
                maxZoomLevel={MAX_MAP_ZOOM}
              />
              {mapReady && (
                <PointAnnotation
                  ref={detailPinRef}
                  id="detail-dest"
                  coordinate={[dLng!, dLat!]}
                  anchor={{ x: 0.5, y: 1 }}
                >
                  {/* pinPad chứa mái pinCap nhô lên (top -5): tràn bound đo
                      là Android cắt nóc marker trên bản release. */}
                  <View style={styles.pinPad} collapsable={false}>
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
                      {/* Icon base64 decode sau lúc chụp bitmap -> onLoad
                          gọi refresh() vẽ lại annotation có icon. */}
                      <MarkerGlyph
                        kind={t.toilet_type}
                        size={26}
                        onLoad={() => detailPinRef.current?.refresh()}
                      />
                    </View>
                  </View>
                </PointAnnotation>
              )}
            </MapView>
            ) : (
              <View style={[styles.map, styles.mapPlaceholder]} />
            )
          ) : (
            <GoongMapFallback style={styles.map} compact />
          )
        ) : (
          <View style={styles.mapFallback}>
            <ArtTile source={ONBOARD_ART_1.source} size={64} radius={22} />
            <Text style={styles.mapFallbackTitle}>Chưa có vị trí</Text>
            <Text style={styles.mapFallbackDesc}>
              {t.address ?? "Địa điểm này chưa có tọa độ nên không vẽ bản đồ được."}
            </Text>
          </View>
        )}
        {(mapFailed || goongStyleFailed) && hasCoords && mapConfigured ? (
          <MapLoadOverlay
            offline={!online}
            onRetry={() => {
              setMapReady(false);
              setMapFailed(false);
              setMapEpoch((e) => e + 1);
              retryGoongStyle();
            }}
          />
        ) : null}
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
              const onFav = () =>
                toggleFav({
                  id,
                  name: t.name,
                  toilet_type: t.toilet_type ?? null,
                  address: t.address,
                  ward: t.ward ?? null,
                  landmarks: t.landmarks ?? null,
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
              if (
                !requireLogin(
                  () => navigation.navigate("Login"),
                  "lưu địa điểm yêu thích",
                  onFav,
                )
              )
                return;
              onFav();
            }}
            hitSlop={12}
            style={styles.mapBtn}
            accessibilityRole="button"
            accessibilityLabel={hasFav ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích"}
          >
            <PopHeart active={hasFav} size={30} />
          </TouchableOpacity>
        </View>
        {/* Trạng thái nổi trên map: mở/đóng + điểm sao, nhìn là biết. */}
        <View style={styles.statusPill}>
          <Text
            style={[
              styles.statusDot,
              t.open_now
                ? styles.open
                : t.open_now === false
                  ? styles.statusDotClosed
                  : styles.unknown,
            ]}
          >
            ●
          </Text>
          <Text style={styles.statusPillText}>{openLabel(t.open_now)}</Text>
          <View style={styles.statusDiv} />
          <View style={styles.statusStarRow}>
            <ArtIcon name="star" size={16} />
            <Text style={styles.statusStar}>
              {t.rating != null ? t.rating.toFixed(1) : "Mới"}
            </Text>
          </View>
        </View>
      </View>

      {/* Bottom sheet: gutter 16, gap 16, radius 22 top, overlaps map */}
      <ScrollView
        style={styles.sheet}
        contentContainerStyle={[
          styles.sheetPad,
          {
            paddingBottom: spacing.xl,
            paddingLeft: spacing.lg + insets.left,
            paddingRight: spacing.lg + insets.right,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {offlineView ? (
          <View style={styles.offlineBanner}>
            <ArtIcon name="clock" size={18} />
            <Text style={styles.offlineBannerText}>
              {!online
                ? "Đang ngoại tuyến — đang xem dữ liệu đã lưu trên máy. Yêu thích vẫn lưu trên máy và tự đồng bộ khi có mạng."
                : detail.isFetching
                  ? "Đang hiển thị dữ liệu đã lưu trên máy trong khi tải bản mới..."
                  : "Không kết nối được máy chủ — đang hiển thị dữ liệu đã lưu trên máy."}
            </Text>
          </View>
        ) : null}
        <View style={styles.nameRow}>
          <MarkerGlyph kind={t.toilet_type} size={32} />
          <Text style={styles.name}>{displayName}</Text>
        </View>
        {showTypeLabel ? <Text style={styles.typeLabel}>{placeIcon.label}</Text> : null}
        <Text style={styles.address}>{t.address ?? "Chưa cập nhật địa chỉ"}</Text>
        {/* Mở/đóng đã có pill nổi trên map — hàng này chỉ còn điểm + số đánh giá. */}
        <View style={styles.ratingRow}>
          <View style={styles.ratingBadge}>
            <ArtIcon name="star" size={16} />
            <Text style={styles.rating}>
              {t.rating != null
                ? `${t.rating.toFixed(1)} · ${t.review_count.toLocaleString("vi-VN")} lượt đánh giá${ratingSource ? ` (${ratingSource})` : ""}`
                : "Mới · chưa có đánh giá"}
            </Text>
          </View>
        </View>

        {/* Thông tin nhanh ngay dưới tên: giờ mở / giá / giới tính / xác minh —
            đủ để quyết định "đi được không" trước khi đọc mô tả dài. */}
        <Card>
          {ward ? (
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Phường / xã</Text>
              <Text style={styles.infoVal}>{ward}</Text>
            </View>
          ) : null}
          {landmarks ? (
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Địa danh</Text>
              <Text style={styles.infoVal}>{landmarks}</Text>
            </View>
          ) : null}
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Giờ mở</Text>
            <Text style={styles.infoVal} numberOfLines={1}>
              {openLabel(t.open_now)}
              {t.opening_hours ? ` · ${t.opening_hours}` : ""}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Giá</Text>
            <Text style={styles.infoVal}>{priceLabel}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Giới tính</Text>
            <Text style={styles.infoVal}>{genderLabel}</Text>
          </View>
          <View style={[styles.infoRow, styles.infoRowLast]}>
            <Text style={styles.infoKey}>Xác minh</Text>
            <Text style={styles.infoVal} numberOfLines={1}>
              {verificationLabel(t.verification.status)}
              {t.verification.last_verified_at
                ? ` · ${timeAgo(t.verification.last_verified_at)}`
                : ""}
            </Text>
          </View>
          <TouchableOpacity
            onPress={openVerify}
            disabled={verifiedByMe || submitVerify.isPending}
            activeOpacity={0.85}
            style={[styles.verifyCta, verifiedByMe && styles.verifyCtaDone]}
            accessibilityRole="button"
            accessibilityLabel={
              verifiedByMe
                ? "Bạn đã xác minh địa điểm"
                : "Xác minh địa điểm, nhận 10 điểm"
            }
            accessibilityState={{
              disabled: verifiedByMe || submitVerify.isPending,
            }}
          >
            <View style={styles.verifyCtaIcon}>
              {submitVerify.isPending ? (
                <ActivityIndicator size="small" color={colors.primaryDark} />
              ) : (
                <ArtIcon name={verifiedByMe ? "check" : "shield"} size={22} />
              )}
            </View>
            <View style={styles.verifyCtaBody}>
              <Text style={styles.verifyCtaTitle}>
                {verifiedByMe
                  ? "Bạn đã xác minh địa điểm"
                  : "Xác minh địa điểm này"}
              </Text>
              <Text style={styles.verifyCtaSub}>
                {verifiedByMe
                  ? "Cảm ơn bạn đã giúp cộng đồng tin tưởng hơn."
                  : "Giúp mọi người tin tưởng hơn · nhận +10 điểm"}
              </Text>
            </View>
            {!verifiedByMe && !submitVerify.isPending ? (
              <View style={styles.verifyPts}>
                <Text style={styles.verifyPtsText}>+10</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </Card>

        {/* Photos: strip khi đã có ảnh; chưa có thì hàng gọn + CTA thay hộp
            trống cao để nội dung khác lên sớm hơn. */}
        {photoItems.length > 0 ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.photoStrip}
            >
              {photoItems.map((p, i) => (
                <TouchableOpacity
                  key={p.id}
                  activeOpacity={0.85}
                  onPress={() =>
                    setLightbox({
                      urls: photoItems.map((x) => x.url),
                      index: i,
                    })
                  }
                  accessibilityRole="imagebutton"
                  accessibilityLabel="Phóng to ảnh"
                >
                  <CachedImage
                    source={{ uri: thumbUrl(p.url) }}
                    style={styles.photoThumb}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
            <ArtButton
              art={upload.isPending ? "detailAddPhotoBusy" : "detailAddPhoto"}
              onPress={pickPhotoSource}
              accessibilityLabel="Thêm ảnh"
              style={styles.addPhotoWrap}
            />
          </>
        ) : (
          <TouchableOpacity
            onPress={pickPhotoSource}
            activeOpacity={0.85}
            style={styles.photoEmpty}
            accessibilityRole="button"
            accessibilityLabel="Thêm ảnh đầu tiên"
          >
            <View style={styles.photoEmptyTile}>
              <ArtIcon name="camera" size={28} />
            </View>
            <View style={styles.photoEmptyBody}>
              <Text style={styles.photoEmptyTitle}>
                {upload.isPending ? "Đang tải ảnh..." : "Chưa có ảnh"}
              </Text>
              <Text style={styles.photoEmptySub} numberOfLines={1}>
                {!online ? "Kết nối mạng để thêm ảnh" : "Chia sẻ ảnh đầu tiên nhé"}
              </Text>
            </View>
            <Image
              source={BUTTON_ART.detailPhotoCta.source}
              style={styles.photoCtaArt}
              resizeMode="contain"
              accessible={false}
            />
          </TouchableOpacity>
        )}

        {/* Tổng quan: render cột content, đặt sau cụm thông tin nhanh. */}
        <View style={styles.overview}>
          <Text style={styles.overviewTitle}>Tổng quan</Text>
          {t.content ? (
            <Text style={styles.overviewText}>{t.content}</Text>
          ) : (
            <Text style={styles.overviewText}>{placeIcon.label}</Text>
          )}
        </View>

        {/* Tiện ích: render đủ 5 mục kể cả phủ định (✓ có / — không /
            ? chưa rõ) để user phân biệt "không có" với "thiếu data". */}
        <View style={styles.featsBlock}>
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
          <Text style={styles.featLegend}>✓ Có · — Không · ? Chưa rõ</Text>
        </View>

        {/* Báo cáo vấn đề: gửi BE để cộng đồng/quản trị viên kiểm tra. */}
        <Text style={styles.sectionTitle}>Báo cáo vấn đề</Text>
        <View style={styles.formCard}>
          <Text style={styles.formLabel}>Thấy thông tin chưa đúng?</Text>
          <Text style={styles.reportHint}>
            Chọn vấn đề bạn gặp phải để quản trị viên kiểm tra.
          </Text>
          <View style={styles.choiceRow}>
            {REPORT_OPTIONS.map((o) => {
              const active = reportType === o.type;
              return (
                <TouchableOpacity
                  key={o.type}
                  onPress={() => setReportType(active ? null : o.type)}
                  style={[styles.choiceChip, active && styles.choiceChipOn]}
                  accessibilityRole="button"
                  accessibilityLabel={o.label}
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      active && styles.choiceChipTextOn,
                    ]}
                  >
                    {o.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            style={styles.commentInput}
            placeholder="Mô tả thêm (không bắt buộc)..."
            placeholderTextColor={colors.muted}
            multiline
            value={reportComment}
            onChangeText={setReportComment}
            onFocus={() => {
              requireLogin(() => navigation.navigate("Login"), "báo cáo vấn đề");
            }}
            maxLength={2000}
          />
          <TouchableOpacity
            onPress={() => {
              if (submitReport.isPending) return;
              if (!reportType) {
                noti(
                  "Chưa chọn vấn đề",
                  "Chọn loại vấn đề bạn gặp phải trước khi gửi báo cáo nhé.",
                );
                return;
              }
              if (!useConnectivity.getState().online) {
                noti(
                  "Đang ngoại tuyến",
                  "Cần kết nối mạng để gửi báo cáo.",
                );
                return;
              }
              if (
                !requireLogin(
                  () => navigation.navigate("Login"),
                  "báo cáo vấn đề",
                  () => submitReport.mutate(reportType),
                )
              ) {
                return;
              }
              submitReport.mutate(reportType);
            }}
            disabled={submitReport.isPending}
            style={[
              styles.reportBtn,
              submitReport.isPending && styles.reportBtnBusy,
            ]}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={
              submitReport.isPending ? "Đang gửi báo cáo" : "Gửi báo cáo"
            }
          >
            <Text style={styles.reportBtnText}>
              {submitReport.isPending ? "Đang gửi..." : "Gửi báo cáo"}
            </Text>
          </TouchableOpacity>
        </View>
        {/* Reviews */}
        <Text style={styles.sectionTitle}>
          Đánh giá từ cộng đồng{reviews.data ? ` (${reviewTotal})` : ""}
        </Text>
        {/* Form đánh giá: nền tint teal để tách khỏi review của người khác. */}
        <View style={styles.formCard}>
          <Text style={styles.formLabel}>WC này thế nào với bạn?</Text>
          <View style={styles.starRow}>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity
                key={s}
                onPress={() => setStars(s)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Chấm ${s} sao`}
                accessibilityState={{ selected: s <= stars }}
              >
                <ArtIcon
                  name="star"
                  size={36}
                  style={s > stars ? styles.starOff : undefined}
                />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.rateLabel}>{RATING_LABELS[stars]}</Text>
          <Text style={styles.formSubLabel}>Độ sạch sẽ (tùy chọn)</Text>
          <View style={styles.choiceRow}>
            {[1, 2, 3, 4, 5].map((n) => {
              const active = cleanliness === n;
              return (
                <TouchableOpacity
                  key={n}
                  onPress={() => setCleanliness(active ? null : n)}
                  style={[styles.choiceChip, active && styles.choiceChipOn]}
                  accessibilityRole="button"
                  accessibilityLabel={`Sạch sẽ ${n} trên 5`}
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      active && styles.choiceChipTextOn,
                    ]}
                  >
                    {n}/5
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.formSubLabel}>Ngày ghé (tùy chọn)</Text>
          <View style={styles.dateRow}>
            <TouchableOpacity
              style={styles.dateField}
              onPress={() => setShowVisitedPicker((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Chọn ngày ghé"
              accessibilityState={{ expanded: showVisitedPicker }}
            >
              <Text style={visitedAt ? styles.dateValue : styles.datePlaceholder}>
                {visitedAt ? formatDay(visitedAt) : "Chọn ngày"}
              </Text>
            </TouchableOpacity>
            {visitedAt ? (
              <TouchableOpacity
                onPress={() => {
                  setVisitedAt(null);
                  setShowVisitedPicker(false);
                }}
                hitSlop={10}
                style={styles.dateClear}
                accessibilityRole="button"
                accessibilityLabel="Xóa ngày ghé"
              >
                <Text style={styles.dateClearText}>×</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {showVisitedPicker ? (
            <View style={styles.datePickerWrap}>
              <DateTimePicker
                value={visitedAt ?? new Date()}
                mode="date"
                maximumDate={new Date()}
                display={Platform.OS === "ios" ? "inline" : "default"}
                onChange={(event, date) => {
                  if (Platform.OS !== "ios") setShowVisitedPicker(false);
                  if (event.type === "set" && date) {
                    setVisitedAt(normalizeVisitedAt(date));
                  }
                }}
              />
              {Platform.OS === "ios" ? (
                <TouchableOpacity
                  onPress={() => setShowVisitedPicker(false)}
                  style={styles.dateDone}
                  accessibilityRole="button"
                  accessibilityLabel="Xong"
                >
                  <Text style={styles.dateDoneText}>Xong</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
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
                    accessibilityRole="imagebutton"
                    accessibilityLabel="Phóng to ảnh"
                  >
                    <CachedImage source={{ uri: ph.uri }} style={styles.attachThumb} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setReviewPhotos((p) => p.filter((_, j) => j !== i))}
                    hitSlop={12}
                    style={styles.attachX}
                    accessibilityRole="button"
                    accessibilityLabel="Xóa ảnh này"
                  >
                    <XMark size={12} color={colors.surface} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.attachBtns}>
            <ArtButton
              art="detailAttachCamera"
              onPress={() => attachReviewPhoto("camera")}
              accessibilityLabel="Chụp ảnh"
            />
            <ArtButton
              art="detailAttachLibrary"
              onPress={() => attachReviewPhoto("library")}
              accessibilityLabel="Thư viện"
            />
          </View>
          <ArtButton
            art={
              submitReview.isPending
                ? "detailReviewBusy"
                : REVIEW_ART[Math.max(0, Math.min(5, stars))]
            }
            onPress={() => {
              if (submitReview.isPending) return;
              if (stars < 1) {
                noti(
                  "Chưa chọn số sao",
                  "Chạm vào số sao (1–5) để chấm điểm trước khi gửi nhé.",
                );
                return;
              }
              if (!useConnectivity.getState().online) {
                noti(
                  "Đang ngoại tuyến",
                  "Cần kết nối mạng để gửi đánh giá.",
                );
                return;
              }
              if (
                !requireLogin(
                  () => navigation.navigate("Login"),
                  "gửi đánh giá",
                  () => submitReview.mutate(),
                )
              )
                return;
              submitReview.mutate();
            }}
            disabled={submitReview.isPending}
            accessibilityLabel={
              submitReview.isPending
                ? "Đang gửi..."
                : stars > 0
                  ? `Gửi đánh giá ${stars} sao`
                  : "Gửi đánh giá"
            }
          />
        </View>
        {!online && !reviews.data ? (
          <View style={styles.stateMini}>
            <Text style={styles.stateMiniText}>
              Đang ngoại tuyến — chưa tải được đánh giá cộng đồng.
            </Text>
          </View>
        ) : reviews.isLoading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : reviews.isError ? (
          <TouchableOpacity
            onPress={() => reviews.refetch()}
            hitSlop={12}
            style={styles.retryBox}
            accessibilityRole="button"
            accessibilityLabel="Không tải được đánh giá. Thử lại"
          >
            <Text style={styles.retry}>Không tải được đánh giá. Thử lại</Text>
          </TouchableOpacity>
        ) : reviewItems.length === 0 ? (
          <View style={styles.stateMini}>
            <Text style={styles.stateMiniText}>
              Chưa có đánh giá nào — hãy là người đầu tiên nhé!
            </Text>
          </View>
        ) : (
          <>
            {reviewItems.map((r) => {
            const displayName = r.user?.name || "Khách";
            const avatarBg = avatarTile(displayName);
            return (
              <Card
                key={r.id}
                onPress={() => setDiscussion(r)}
                accessibilityLabel={`Xem thảo luận đầy đủ của ${displayName}`}
              >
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
                    <ArtIcon name="star" size={15} />
                    <Text style={styles.reviewStars}>
                      {Math.max(1, Math.min(5, r.rating))}
                    </Text>
                  </View>
                </View>
                {r.cleanliness != null && (
                  <Text style={styles.cleanPill}>Sạch sẽ {r.cleanliness}/5</Text>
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
                        accessibilityRole="imagebutton"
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
                <Text style={styles.reviewOpenHint}>Xem đầy đủ ›</Text>
              </Card>
            );
          })}
            {reviews.hasNextPage ? (
              <TouchableOpacity
                onPress={() => reviews.fetchNextPage()}
                disabled={reviews.isFetchingNextPage}
                accessibilityRole="button"
                accessibilityLabel={
                  reviews.isFetchingNextPage
                    ? "Đang tải thêm đánh giá"
                    : `Tải thêm ${Math.max(reviewTotal - reviewItems.length, 0)} đánh giá`
                }
                accessibilityState={{
                  disabled: reviews.isFetchingNextPage,
                  busy: reviews.isFetchingNextPage,
                }}
                style={styles.loadMore}
              >
                <Text style={styles.loadMoreText}>
                  {reviews.isFetchingNextPage
                    ? "Đang tải..."
                    : `Tải thêm ${Math.max(reviewTotal - reviewItems.length, 0)} đánh giá`}
                </Text>
              </TouchableOpacity>
            ) : null}
          </>
        )}

      </ScrollView>

      {/* Lightbox phóng to ảnh: full-res + pinch-zoom + chuyển ảnh. */}
      <PhotoLightbox
        visible={lightbox != null}
        urls={lightbox?.urls ?? []}
        index={lightbox?.index ?? 0}
        onClose={() => setLightbox(null)}
      />

      {/* Modal thảo luận: chạm review để đọc đầy đủ + thông tin chi tiết. */}
      <ReviewDiscussionModal
        visible={discussion != null}
        review={discussion}
        placeName={displayName}
        onClose={() => setDiscussion(null)}
      />

      {/* Sticky CTA thumb-zone: luôn với tới được, khỏi cuộn tìm. */}
      <View
        style={[
          styles.footer,
          {
            paddingBottom: spacing.md + insets.bottom,
            paddingLeft: spacing.lg + insets.left,
            paddingRight: spacing.lg + insets.right,
          },
        ]}
      >
        <View style={styles.footerMain}>
          {!online ? (
            <Text style={styles.footerOfflineHint}>
              Cần kết nối mạng để mở chỉ đường
            </Text>
          ) : null}
          <ArtButton
            art="detailDirectionsXl"
            onPress={openDirections}
            disabled={!online}
            accessibilityLabel={
              online ? "Chỉ đường" : "Chỉ đường, cần kết nối mạng"
            }
            fluid
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  // Kawaii Map area: h280 full-bleed với sheet bo 28 tràn lên trên.
  mapArea: { height: 280, backgroundColor: colors.mapBg },
  map: { flex: 1 },
  mapPlaceholder: { backgroundColor: colors.mapBg },
  mapFallback: {
    flex: 1,
    backgroundColor: colors.mapBg,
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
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
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: colors.surface,
    // shadowColor: colors.primaryDark,
    // shadowOpacity: 0.25,
    // shadowRadius: 10,
    // shadowOffset: { width: 0, height: 5 },
    // Trong <PointAnnotation>: bỏ elevation trên Android để khỏi cắt bitmap.
    elevation: Platform.OS === "android" ? 0 : 6,
  },
  pinCap: {
    position: "absolute",
    top: -5,
    width: 28,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.surface,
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
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    // shadowColor: colors.primaryDark,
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
  statusDiv: { width: 1, height: 16, backgroundColor: colors.line },
  statusStarRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  statusStar: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.amber,
  },
  // Sticky CTA thumb-zone: thanh trắng viền aqua ôm đáy màn hình.
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: spacing.md,
    gap: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -6 },
    elevation: 8,
  },
  footerMain: { flex: 1, minWidth: 0 },
  footerOfflineHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.body,
    textAlign: "center",
    marginBottom: 6,
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -24,
    minWidth: 0,
  },
  sheetPad: { padding: spacing.lg, gap: spacing.lg, flexGrow: 1, minWidth: 0 },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 14,
    backgroundColor: colors.skySoft,
    borderWidth: 1,
    borderColor: colors.line,
  },
  offlineBannerText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.medium,
    color: colors.ink,
  },
  stateRoot: { flex: 1, backgroundColor: colors.canvas },
  stateHeader: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  stateHeaderTitle: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  stateHeaderSide: { width: 44 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  errorState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: spacing.xl,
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
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: outline.aqua30,
    borderRadius: 20,
    padding: spacing.lg,
    minWidth: 0,
    flexShrink: 1,
    shadowColor: colors.primaryDark,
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
  starRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: spacing.sm, marginBottom: 4 },
  starOff: { tintColor: colors.line },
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
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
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
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  // Hộp mời đánh giá đầu tiên: empty state thành cơ hội (Peak-End).
  stateMini: {
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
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
  loadMore: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
  },
  loadMoreText: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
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
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    shadowColor: colors.primaryDark,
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
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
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
  reviewPhotoStrip: { gap: spacing.sm, marginTop: spacing.sm },
  reviewPhotoThumb: { width: 128, height: 88, borderRadius: 16 },
  reviewOpenHint: {
    alignSelf: "flex-end",
    marginTop: spacing.xs,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  headerSpacer: { flex: 1 },
  // Kawaii handle: căn giữa, aqua pill 48x5.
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
  ratingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.amberBg,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  rating: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.amber,
    fontFamily: fonts.bold,
    flexShrink: 1,
  },
  // Chưa có ảnh: hàng gọn + CTA thay hộp trống cao 120dp.
  photoEmpty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: outline.aqua30,
    borderStyle: "dashed",
    backgroundColor: colors.surfaceTint,
  },
  photoEmptyTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  photoEmptyBody: { flex: 1, minWidth: 0 },
  photoEmptyTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  photoEmptySub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  photoCtaArt: {
    width: BUTTON_ART.detailPhotoCta.width,
    height: BUTTON_ART.detailPhotoCta.height,
    flexShrink: 0,
  },
  // Đã có ảnh: nút ảnh "Thêm ảnh" gọn, không chiếm cả hàng.
  addPhotoWrap: { alignSelf: "flex-start" },
  open: { color: colors.ok },
  unknown: { color: colors.muted },
  // Đóng cửa dùng error đậm (đỏ nhạt #FF7A7A chỉ đạt ~2.5:1 trên trắng).
  statusDotClosed: { color: colors.error },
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
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: outline.aqua20,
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
  // Kawaii amenities: pastel pills thay cho text trơn.
  featsBlock: { gap: 6 },
  featLegend: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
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
    borderColor: outline.aqua30,
  },
  amenityOff: {
    color: colors.muted,
    backgroundColor: colors.canvas,
    borderColor: colors.line,
  },
  photoStrip: { gap: spacing.sm },
  photoThumb: { width: 160, height: 112, borderRadius: 20 },
  formSubLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
    marginTop: spacing.sm,
    marginBottom: 6,
  },
  choiceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  choiceChip: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceChipOn: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  choiceChipText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  choiceChipTextOn: {
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  dateField: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  dateValue: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  datePlaceholder: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  dateClear: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  dateClearText: {
    fontSize: 18,
    lineHeight: 20,
    color: colors.muted,
    fontFamily: fonts.semiBold,
  },
  datePickerWrap: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  dateDone: {
    alignSelf: "flex-end",
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: "center",
  },
  dateDoneText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  reportHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
    marginTop: 4,
    marginBottom: spacing.sm,
  },
  reportBtn: {
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  reportBtnBusy: { opacity: 0.65 },
  reportBtnText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  verifyCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
  },
  verifyCtaDone: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.line,
  },
  verifyCtaIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.aqua25,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  verifyCtaBody: { flex: 1, minWidth: 0, gap: 1 },
  verifyCtaTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  verifyCtaSub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  verifyPts: {
    minWidth: 42,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  verifyPtsText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.surface,
  },
});
