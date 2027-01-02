import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import DateTimePicker from "@react-native-community/datetimepicker";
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
import { CachedImage } from "../components/CachedImage";
import { PhotoLightbox } from "../components/PhotoLightbox";
import { ArtButton } from "../components/ArtButton";
import { ArtIcon } from "../components/ArtIcon";
import { ArtTile } from "../components/ArtTile";
import { CELEBRATE_ART, CHECKIN_PHOTO_ART } from "../assets/slideArtSource";
import {
  BusGlyph,
  Chevron,
  ClockGlyph,
  CoffeeGlyph,
  FoodGlyph,
  GasGlyph,
  HospitalGlyph,
  MallGlyph,
  MoreGlyph,
  ParkGlyph,
  StoreGlyph,
  ToiletGlyph,
  XMark,
} from "../components/icons";
import { useMapStore } from "../stores/mapStore";
import { useHistory } from "../stores/history";
import { useNotiDialog, type NotiAction } from "../stores/dialog";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { noti } from "../utils/noti";
import { colors, fonts, outline, shadow, spacing } from "../theme";
import {
  resolveHit,
  reverseGeocode,
  searchAddress,
  type GeocodeHit,
} from "../services/geocode";

// Label hiển thị + giá trị enum khớp BE ToiletType (gửi sai BE trả 422).
const TYPES = [
  { label: "Công cộng", value: "PUBLIC" },
  { label: "Cửa hàng tiện lợi", value: "CONVENIENCE_STORE" },
  { label: "Quán cà phê", value: "CAFE" },
  { label: "Trung tâm thương mại", value: "MALL" },
  { label: "Cây xăng", value: "GAS_STATION" },
  { label: "Nhà hàng", value: "RESTAURANT" },
  { label: "Giao thông / bến tàu", value: "TRANSPORT" },
  { label: "Công viên", value: "PARK" },
  { label: "Bệnh viện", value: "HOSPITAL" },
  { label: "Khác", value: "OTHER" },
] as const;

type TypeValue = (typeof TYPES)[number]["value"];

const TYPE_TINTS: Record<TypeValue, string> = {
  PUBLIC: colors.accentSoft,
  CONVENIENCE_STORE: colors.peach,
  CAFE: colors.sunny,
  MALL: colors.skySoft,
  GAS_STATION: colors.mintBg,
  RESTAURANT: colors.blush,
  TRANSPORT: colors.lilac,
  PARK: colors.mint,
  HOSPITAL: colors.roseBg,
  OTHER: colors.aqua,
};

const GENDERS = [
  { label: "Nam", value: "MALE" },
  { label: "Nữ", value: "FEMALE" },
  { label: "Unisex", value: "UNISEX" },
] as const;

type GenderValue = (typeof GENDERS)[number]["value"];

const FEATURE_KEYS = [
  { key: "wheelchair", label: "Xe lăn" },
  { key: "baby_changing", label: "Thay tã" },
  { key: "bidet", label: "Vòi xịt" },
  { key: "shower", label: "Vòi sen" },
] as const;

const STEPS = [
  { key: "photo", label: "Ảnh" },
  { key: "info", label: "Thông tin" },
  { key: "details", label: "Chi tiết" },
] as const;

type StepIndex = 0 | 1 | 2;
type FocusField = "name" | "address" | "content" | null;
type Nav = NativeStackNavigationProp<RootStackParamList>;

// Chuẩn hoá giờ "7:00" / "07:00" / "0730" -> "HH:MM"; null nếu không hợp lệ.
function parseHHMM(raw: string): string | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

// Giá trị khởi tạo cho time picker: giữ giờ đã chọn, chưa có thì gợi ý 07:00/22:00.
function timePickerValue(hhmm: string, fallbackHour: number): Date {
  const d = new Date();
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  d.setHours(m ? Number(m[1]) : fallbackHour, m ? Number(m[2]) : 0, 0, 0);
  return d;
}

function toHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// Icon minh hoạ cho từng loại nơi (đồng bộ bộ glyph kawaii của app).
function TypeIcon({ value, size = 24 }: { value: TypeValue; size?: number }) {
  switch (value) {
    case "PUBLIC":
      return <ToiletGlyph size={size} />;
    case "CONVENIENCE_STORE":
      return <StoreGlyph size={size} />;
    case "CAFE":
      return <CoffeeGlyph size={size} />;
    case "MALL":
      return <MallGlyph size={size} />;
    case "GAS_STATION":
      return <GasGlyph size={size} />;
    case "RESTAURANT":
      return <FoodGlyph size={size} />;
    case "TRANSPORT":
      return <BusGlyph size={size} />;
    case "PARK":
      return <ParkGlyph size={size} />;
    case "HOSPITAL":
      return <HospitalGlyph size={size} />;
    case "OTHER":
    default:
      return <MoreGlyph size={size} />;
  }
}

// Lỗi nội dòng ngay dưới field: icon "!" + chữ đỏ, đọc được bằng screen reader.
function ErrorNote({ text }: { text: string }) {
  return (
    <View style={styles.errorNote} accessibilityLiveRegion="polite">
      <View
        style={styles.errorNoteIcon}
        accessible={false}
        importantForAccessibility="no"
      >
        <Text style={styles.errorNoteIconText}>!</Text>
      </View>
      <Text style={styles.errorNoteText}>{text}</Text>
    </View>
  );
}

// CTA chính dạng pill teal đậm tự vẽ (dùng cho bước Tiếp tục, đồng bộ với
// ArtButton ở bước lưu cuối).
function PrimaryPill({
  label,
  onPress,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.primaryBtn, style]}
    >
      <Text style={styles.primaryBtnText}>{label}</Text>
      <View
        style={styles.primaryBtnArrow}
        accessible={false}
        importantForAccessibility="no"
      >
        <Chevron direction="right" size={9} color={colors.primaryDark} />
      </View>
    </TouchableOpacity>
  );
}

// Màn check-in: wizard 3 bước (Ảnh → Thông tin → Chi tiết) thân thiện,
// mỗi bước chỉ hỏi đúng việc cần làm; bước cuối tổng kết trước khi lưu.
export function CheckinScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const qc = useQueryClient();
  const reducedMotion = useReducedMotion();

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoType, setPhotoType] = useState("image/jpeg");
  const [compressing, setCompressing] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  // Gõ địa chỉ -> API tìm kiếm trả kèm toạ độ; chọn gợi ý thì lấy luôn
  // toạ độ đó để lưu cùng check-in (không cần ghim vị trí GPS).
  const [suggestions, setSuggestions] = useState<GeocodeHit[]>([]);
  const [suggLoading, setSuggLoading] = useState(false);
  const [suggError, setSuggError] = useState(false);
  const [picked, setPicked] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  // Chạm gợi ý -> gọi place detail lấy toạ độ (Goong autocomplete không có
  // lat/lng); banner "Đang xác định vị trí…" cho tới lúc có kết quả.
  const [resolving, setResolving] = useState(false);
  const pickedTextRef = useRef<string | null>(null);
  const searchSeq = useRef(0);
  const resolveSeq = useRef(0);
  const activeRef = useRef(true);
  const [type, setType] = useState<(typeof TYPES)[number]>(TYPES[0]);
  const [gender, setGender] = useState<GenderValue | null>(null);
  const [content, setContent] = useState("");
  const [isOpen24h, setIsOpen24h] = useState(false);
  const [isFree, setIsFree] = useState<boolean | null>(null);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  // Khung giờ đóng/mở (24h): chọn qua time picker, gửi BE dạng "HH:MM-HH:MM".
  const [openTime, setOpenTime] = useState("");
  const [closeTime, setCloseTime] = useState("");
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<"open" | "close" | null>(null);
  // Lightbox xem lại ảnh đã chụp trước khi lưu.
  const [previewOpen, setPreviewOpen] = useState(false);
  // Lỗi nội dòng cho 2 trường bắt buộc.
  const [nameError, setNameError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  // Wizard: bước đang xem + bước xa nhất đã mở (để pill bước trước bấm lại được).
  const [step, setStep] = useState<StepIndex>(0);
  const [maxStep, setMaxStep] = useState<StepIndex>(0);
  const [focusedField, setFocusedField] = useState<FocusField>(null);
  // Màn ăn mừng sau khi lưu thành công (Peak-End): thay vì toast khô + đóng.
  const [celebrate, setCelebrate] = useState<{
    id: string;
    photoFailed: boolean;
    photoError?: string | null;
    pointsAwarded?: number;
    totalPoints?: number;
    levelName?: string;
  } | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const hoursCardY = useRef(0);
  const nameRef = useRef<TextInput>(null);
  const addressRef = useRef<TextInput>(null);
  // Chuyển bước: fade + trượt nhẹ lên (tắt khi hệ thống giảm chuyển động).
  const stepAnim = useRef(new Animated.Value(1)).current;
  const prevStep = useRef<StepIndex>(0);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      searchSeq.current += 1;
      resolveSeq.current += 1;
    };
  }, []);

  useEffect(() => {
    if (prevStep.current === step) return;
    prevStep.current = step;
    stepAnim.stopAnimation();
    if (reducedMotion) {
      stepAnim.setValue(1);
      return;
    }
    Animated.timing(stepAnim, {
      toValue: 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [step, reducedMotion, stepAnim]);

  // Gõ địa chỉ -> gọi API tìm kiếm địa chỉ (debounce 500ms, bỏ kết quả cũ).
  // Text trùng địa chỉ vừa chọn thì không gọi lại.
  useEffect(() => {
    const q = address.trim();
    const seq = ++searchSeq.current;
    if (pickedTextRef.current !== null && q === pickedTextRef.current) {
      setSuggestions([]);
      setSuggLoading(false);
      setSuggError(false);
      return;
    }
    if (q.length < 2) {
      setSuggestions([]);
      setSuggLoading(false);
      setSuggError(false);
      return;
    }
    setSuggestions([]);
    setSuggLoading(true);
    setSuggError(false);
    const timer = setTimeout(async () => {
      const st = useMapStore.getState();
      const bias = st.userLocation ?? st.center;
      let list: GeocodeHit[] = [];
      try {
        list = await searchAddress(q, bias);
      } catch {
        list = [];
      }
      if (!activeRef.current || searchSeq.current !== seq) return;
      setSuggestions(list.slice(0, 5));
      setSuggLoading(false);
      setSuggError(list.length === 0);
    }, 500);
    return () => clearTimeout(timer);
  }, [address]);

  const scrollTop = () => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const goStep = (next: StepIndex) => {
    if (next === step) return;
    Keyboard.dismiss();
    setPickerFor(null);
    setFocusedField(null);
    if (!reducedMotion) stepAnim.setValue(0);
    setStep(next);
    scrollTop();
  };

  const advanceFromPhoto = () => {
    setMaxStep((m) => (m < 1 ? 1 : m));
    goStep(1);
  };

  const advanceFromInfo = () => {
    const hasName = sanitizeText(name, 120).length > 0;
    const hasAddr = picked !== null;
    setNameError(hasName ? null : "Nhập tên địa điểm để lưu nhé.");
    setAddressError(
      hasAddr
        ? null
        : 'Chọn địa chỉ từ gợi ý hoặc bấm "Dùng vị trí hiện tại".',
    );
    if (!hasName || !hasAddr) {
      scrollTop();
      setTimeout(() => {
        if (!hasName) nameRef.current?.focus();
        else addressRef.current?.focus();
      }, 120);
      return;
    }
    setMaxStep((m) => (m < 2 ? 2 : m));
    goStep(2);
  };

  // Sửa text sau khi đã chọn gợi ý -> bỏ toạ độ đã chọn.
  const onAddressChange = (t: string) => {
    if (addressError) setAddressError(null);
    if (t !== pickedTextRef.current) {
      pickedTextRef.current = null;
      if (picked) setPicked(null);
      if (resolving) {
        resolveSeq.current += 1;
        setResolving(false);
      }
    }
    setAddress(t);
  };

  const pickSuggestion = async (h: GeocodeHit) => {
    const seq = ++searchSeq.current;
    const resolveId = ++resolveSeq.current;
    setResolving(false);
    setAddressError(null);
    const text = h.full.slice(0, 255);
    pickedTextRef.current = text;
    setAddress(text);
    setSuggestions([]);
    setSuggLoading(false);
    setSuggError(false);
    // Bỏ toạ độ cũ trước: nếu resolve fail mà còn giữ thì check-in dính nhầm
    // vị trí của gợi ý liền trước.
    setPicked(null);
    if (h.latitude != null && h.longitude != null) {
      setPicked({ latitude: h.latitude, longitude: h.longitude });
      return;
    }
    // Goong chỉ trả toạ độ ở place detail -> phải resolve lúc chạm gợi ý.
    setResolving(true);
    let coords: { latitude: number; longitude: number } | null = null;
    try {
      coords = await resolveHit(h);
    } catch {
      coords = null;
    }
    if (!activeRef.current) return;
    if (resolveSeq.current === resolveId) setResolving(false);
    if (searchSeq.current !== seq || resolveSeq.current !== resolveId) return;
    if (!coords) {
      noti(
        "Không xác định được vị trí",
        'Địa chỉ này chưa có toạ độ — thử gợi ý khác hoặc bấm "Dùng vị trí hiện tại".',
      );
      return;
    }
    setPicked(coords);
  };

  const useCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    resolveSeq.current += 1;
    setResolving(false);
    try {
      let coords = useMapStore.getState().userLocation;
      if (!coords) {
        let perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted && perm.canAskAgain) {
          perm = await Location.requestForegroundPermissionsAsync();
        }
        if (!perm.granted) {
          noti(
            "Chưa có quyền vị trí",
            "Bật định vị hoặc gõ địa chỉ rồi chọn từ danh sách gợi ý.",
          );
          return;
        }
        const pos = await Promise.race([
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
        ]);
        const fallbackPos = pos ?? (await Location.getLastKnownPositionAsync());
        if (!fallbackPos) {
          noti(
            "Không lấy được vị trí",
            "Tín hiệu GPS yếu. Bạn có thể nhập địa chỉ từ gợi ý nhé.",
          );
          return;
        }
        coords = {
          latitude: fallbackPos.coords.latitude,
          longitude: fallbackPos.coords.longitude,
        };
        useMapStore.getState().setUserLocation(coords);
      }

      const seq = ++searchSeq.current;
      const hit = await reverseGeocode(coords.latitude, coords.longitude);
      if (!activeRef.current || searchSeq.current !== seq) return;
      const resolved = (hit?.full ?? "Vị trí hiện tại").slice(0, 255);
      pickedTextRef.current = resolved;
      setAddressError(null);
      setAddress(resolved);
      setPicked({ latitude: coords.latitude, longitude: coords.longitude });
      setSuggestions([]);
      setSuggLoading(false);
      setSuggError(false);
    } catch {
      noti(
        "Không lấy được vị trí",
        "Kiểm tra định vị rồi thử lại hoặc nhập địa chỉ từ gợi ý.",
      );
    } finally {
      setLocating(false);
    }
  };

  // Camera xin quyền bằng popup của app trước khi gọi hộp thoại hệ thống;
  // thư viện dùng Photo Picker của hệ thống nên không cần quyền.
  const pickPhoto = async (source: "camera" | "library") => {
    if (compressing) return;
    setCompressing(true);
    try {
      const asset = await (async () => {
        if (source === "camera") {
          if (!(await ensureCameraPermission())) return null;
          // Mở camera thiết bị.
          const shot = await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.8,
            allowsEditing: false,
          });
          if (shot.canceled || !shot.assets[0]) return null;
          return shot.assets[0];
        }
        const picked = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.8,
          allowsEditing: false,
        });
        if (picked.canceled || !picked.assets[0]) return null;
        return picked.assets[0];
      })();
      if (!asset) return;
      // Nén + resize về JPEG trước khi preview/gửi: ảnh camera gốc 3-8MB
      // xuống còn vài trăm KB, đồng thời convert HEIC iPhone sang JPEG.
      const out = await compressImageAsync(
        asset.uri,
        asset.width,
        asset.height,
        { sourceMimeType: asset.mimeType },
      );
      const size = await fileSizeAsync(out.uri);
      if (size != null && size > MAX_UPLOAD_BYTES) {
        noti("Ảnh quá lớn", "Ảnh sau khi nén vẫn trên 5MB. Chọn ảnh khác nhé.");
        return;
      }
      if (!activeRef.current) return;
      setPhotoUri(out.uri);
      setPhotoType(out.mimeType);
    } catch {
      noti(
        "Không chọn được ảnh",
        "Không mở được camera/thư viện hoặc xử lý ảnh thất bại. Thử lại nhé.",
      );
    } finally {
      setCompressing(false);
    }
  };

  const toggleFeature = (key: string) =>
    setFeatures((f) => ({ ...f, [key]: !f[key] }));

  const save = useMutation({
    mutationFn: async () => {
      const cleanName = sanitizeText(name, 120);
      if (!cleanName) throw new Error("NO_NAME");
      // Khung giờ: nhập 1 trong 2 thì bắt buộc cả 2 phải hợp lệ.
      const openRaw = openTime.trim();
      const closeRaw = closeTime.trim();
      let openingHours: string | undefined = isOpen24h ? "24/7" : undefined;
      if (!isOpen24h && (openRaw || closeRaw)) {
        const po = parseHHMM(openRaw);
        const pc = parseHHMM(closeRaw);
        if (!po || !pc) throw new Error("BAD_HOURS");
        openingHours = `${po}-${pc}`;
      }
      // Toạ độ lấy từ gợi ý địa chỉ của API tìm kiếm và lưu cùng check-in.
      if (!picked) throw new Error("NO_ADDRESS");
      await ensureToken();
      const created = await toiletApi.create({
        name: cleanName,
        latitude: picked.latitude,
        longitude: picked.longitude,
        address: sanitizeText(address, 255) || undefined,
        type: type.value,
        gender: gender ?? undefined,
        content: sanitizeText(content, 5000) || undefined,
        source: "COMMUNITY",
        is_free: isFree ?? undefined,
        features,
        opening_hours: openingHours,
        is_open_24h: isOpen24h || undefined,
      });
      let photoFailed = false;
      let photoError: string | null = null;
      if (photoUri) {
        const uri = photoUri;
        const mime = photoType;
        try {
          await toiletApi.uploadPhoto(created.id, uri, mime);
          qc.invalidateQueries({ queryKey: ["photos", created.id] });
          qc.invalidateQueries({ queryKey: ["me-stats"] });
        } catch (error) {
          photoFailed = true;
          photoError =
            error instanceof ApiError && error.status === 413
              ? "Ảnh vượt quá dung lượng cho phép."
              : error instanceof ApiError && error.status === 415
                ? "Định dạng ảnh chưa được hỗ trợ."
                : error instanceof ApiError && error.status >= 500
                  ? "Máy chủ đang bận. Bạn có thể thử thêm lại ảnh sau."
                  : "Có thể do kết nối mạng. Bạn có thể thử thêm lại ảnh sau.";
        }
      }
      return {
        status: "saved",
        id: created.id,
        gamification: created.gamification,
        photoFailed,
        photoError,
      } as const;
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["nearby"] });
      qc.invalidateQueries({ queryKey: ["me-stats"] });
      qc.invalidateQueries({ queryKey: ["leaderboard"] });
      useHistory
        .getState()
        .log(
          "checkin",
          `Check-in ${name.trim() || "toilet mới"}`,
          address.trim() || null,
          r.id,
        );
      // Peak moment: màn ăn mừng + điểm cộng đồng + CTA xem WC vừa tạo
      // (ending có nudge quay lại), thay vì toast khô rồi đóng.
      setCelebrate({
        id: r.id,
        photoFailed: r.photoFailed,
        photoError: r.photoError,
        pointsAwarded: r.gamification?.points_awarded,
        totalPoints: r.gamification?.points,
        levelName: r.gamification?.level.name,
      });
    },
    onError: (e) => {
      if (e instanceof Error && e.message === "NO_NAME") {
        setNameError("Nhập tên địa điểm để lưu nhé.");
        goStep(1);
        scrollTop();
        setTimeout(() => nameRef.current?.focus(), 150);
      } else if (e instanceof Error && e.message === "BAD_HOURS") {
        setHoursError("Chọn đủ giờ mở và giờ đóng, hoặc bỏ trống cả hai.");
        setPickerFor(null);
        setTimeout(() => {
          scrollRef.current?.scrollTo({
            y: Math.max(hoursCardY.current - 12, 0),
            animated: true,
          });
        }, 100);
      } else if (e instanceof Error && e.message === "NO_ADDRESS") {
        setAddressError('Chọn địa chỉ từ gợi ý hoặc bấm "Dùng vị trí hiện tại".');
        goStep(1);
        scrollTop();
        setTimeout(() => addressRef.current?.focus(), 150);
      } else if (e instanceof ApiError && e.status === 409) {
        const body =
          e.body && typeof e.body === "object"
            ? (e.body as {
                existing_id?: unknown;
                name?: unknown;
                suggestions?: unknown;
              })
            : null;
        const suggestions = Array.isArray(body?.suggestions)
          ? body.suggestions
          : [];
        const first =
          suggestions[0] && typeof suggestions[0] === "object"
            ? (suggestions[0] as { id?: unknown; name?: unknown })
            : null;
        const rawId = body?.existing_id ?? first?.id ?? null;
        const existingId =
          typeof rawId === "string" || typeof rawId === "number"
            ? String(rawId).trim() || null
            : null;
        const rawName = first?.name ?? body?.name ?? null;
        const existingName =
          typeof rawName === "string" && rawName.trim()
            ? rawName.trim()
            : null;
        const existing = existingId
          ? { id: existingId, name: existingName }
          : null;
        const actions: NotiAction[] = existing
          ? [
              {
                label: "Xem WC đã có",
                onPress: () => {
                  navigation.replace("Detail", { id: existing.id });
                },
              },
              { label: "Ở lại", style: "cancel" },
            ]
          : [{ label: "Đã hiểu", style: "cancel" }];
        useNotiDialog.getState().show({
          title: "Gần đây đã có toilet",
          body: existingName
            ? `Trong vòng 30m đã có "${existingName}". Bạn có thể xem WC đó để check-in hoặc thêm ảnh thay vì tạo mới.`
            : "Trong vòng 30m đã có toilet được ghi nhận. Bạn có thể mở WC đó để check-in hoặc thêm ảnh thay vì tạo mới.",
          icon: "plus",
          actions,
        });
      } else if (
        e instanceof ApiError &&
        (e.status === 422 || e.status === 400)
      ) {
        noti(
          "Thông tin chưa hợp lệ",
          "Kiểm tra lại tên, địa chỉ và vị trí rồi thử lại.",
        );
      } else {
        noti(
          "Lỗi",
          "Không lưu được. Kiểm tra mạng / đăng nhập rồi thử lại.",
        );
      }
    },
  });

  const dirty =
    photoUri !== null ||
    name.trim() !== "" ||
    address.trim() !== "" ||
    content.trim() !== "" ||
    gender !== null ||
    isFree !== null ||
    isOpen24h ||
    openTime !== "" ||
    closeTime !== "" ||
    type.value !== TYPES[0].value ||
    Object.values(features).some(Boolean);

  const requestClose = () => {
    if (save.isPending) return;
    if (!dirty) {
      navigation.goBack();
      return;
    }
    useNotiDialog.getState().show({
      title: "Bỏ thay đổi?",
      body: "Thông tin bạn đã nhập sẽ không được lưu.",
      icon: "plus",
      actions: [
        { label: "Tiếp tục điền", style: "cancel" },
        {
          label: "Bỏ thay đổi",
          style: "danger",
          onPress: () => navigation.goBack(),
        },
      ],
    });
  };

  // Back cứng Android: lùi từng bước trong wizard trước khi rời màn; bước 1
  // có dữ liệu thì hỏi xác nhận thay vì đóng mất bản nháp.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (celebrate) return false;
      if (save.isPending) return true;
      if (step > 0) {
        goStep(step === 2 ? 1 : 0);
        return true;
      }
      if (dirty) {
        requestClose();
        return true;
      }
      return false;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrate, save.isPending, step, dirty, reducedMotion]);

  // Peak moment: ăn mừng toàn màn hình thay vì toast khô rồi đóng.
  if (celebrate) {
    return (
      <View style={styles.root}>
        <View style={[styles.blob, styles.blobAqua]} pointerEvents="none" />
        <View style={[styles.blob, styles.blobMint]} pointerEvents="none" />
        <View style={[styles.blob, styles.blobSunny]} pointerEvents="none" />
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.celeb,
            {
              paddingTop: insets.top + spacing.xl,
              paddingBottom: insets.bottom + spacing.xl,
              paddingLeft: spacing.xl + insets.left,
              paddingRight: spacing.xl + insets.right,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <ArtTile source={CELEBRATE_ART.source} size={164} radius={54} />
          <Text style={styles.celebTitle}>Tuyệt vời!</Text>
          <Text style={styles.celebDesc}>
            +1 địa điểm mới cho cộng đồng{"\n"}
            {name.trim() || "WC mới"} đã lên bản đồ.
          </Text>
          {celebrate.photoFailed ? (
            <View
              style={styles.celebPhotoError}
              accessibilityLiveRegion="polite"
            >
              <View style={styles.celebPhotoErrorRow}>
                <View style={styles.celebPhotoErrorIcon}>
                  <ArtIcon name="camera" size={20} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.celebPhotoErrorTitle}>
                    Ảnh chưa tải lên được
                  </Text>
                  <Text style={styles.celebPhotoErrorText}>
                    WC vẫn đã được lưu.{" "}
                    {celebrate.photoError ??
                      "Bạn có thể thêm lại ảnh ở màn chi tiết."}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => navigation.replace("Detail", { id: celebrate.id })}
                activeOpacity={0.85}
                style={styles.celebPhotoRetry}
                accessibilityRole="button"
                accessibilityLabel="Thêm lại ảnh"
              >
                <Text style={styles.celebPhotoRetryText}>Thêm lại ảnh</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {celebrate.pointsAwarded != null && celebrate.pointsAwarded > 0 ? (
            <View style={styles.celebReward}>
              <View style={styles.celebRewardIcon}>
                <ArtIcon name="star" size={24} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.celebRewardTitle}>
                  +{celebrate.pointsAwarded} điểm đóng góp
                </Text>
                <Text style={styles.celebRewardSub}>
                  {celebrate.levelName
                    ? `Cấp ${celebrate.levelName}`
                    : "Cảm ơn đóng góp của bạn"}
                  {typeof celebrate.totalPoints === "number"
                    ? ` · ${celebrate.totalPoints} điểm`
                    : ""}
                </Text>
              </View>
            </View>
          ) : null}
          <View style={styles.celebCtas}>
            <ArtButton
              art="checkinView"
              onPress={() => {
                // Thay luôn màn check-in bằng Detail: back từ Detail về thẳng Main.
                navigation.replace("Detail", { id: celebrate.id });
              }}
              accessibilityLabel="Xem WC vừa tạo"
            />
            <ArtButton
              art="checkinDone"
              onPress={() => navigation.goBack()}
              accessibilityLabel="Xong"
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  const displayName = name.trim() || "Chưa đặt tên";
  const displayAddress = address.trim() || "Chưa có địa chỉ";

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.blob, styles.blobAqua]} pointerEvents="none" />
      <View style={[styles.blob, styles.blobMint]} pointerEvents="none" />
      <View style={[styles.blob, styles.blobSunny]} pointerEvents="none" />

      <View
        style={[
          styles.header,
          {
            paddingLeft: spacing.lg + insets.left,
            paddingRight: spacing.lg + insets.right,
          },
        ]}
      >
        <TouchableOpacity
          onPress={requestClose}
          hitSlop={8}
          activeOpacity={0.8}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Đóng check-in"
        >
          <XMark size={16} color={colors.primaryDark} />
        </TouchableOpacity>
        <Text style={styles.title} accessibilityRole="header">
          Thêm WC mới
        </Text>
        {/* Spacer trong suốt cùng khổ nút đóng để title luôn căn giữa. */}
        <View style={{ width: 44 }} />
      </View>

      <StepPills
        step={step}
        maxStep={maxStep}
        onSelect={(i) => {
          if (!save.isPending) goStep(i);
        }}
        leftInset={insets.left}
        rightInset={insets.right}
      />

      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={[
          styles.body,
          {
            paddingLeft: spacing.lg + insets.left,
            paddingRight: spacing.lg + insets.right,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Animated.View
          style={{
            opacity: stepAnim,
            transform: [
              {
                translateY: stepAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [10, 0],
                }),
              },
            ],
          }}
        >
          {step === 0 ? (
            <>
              <View style={styles.heroWrap}>
                {!photoUri ? (
                  <ArtTile
                    source={CHECKIN_PHOTO_ART.source}
                    size={128}
                    radius={40}
                  />
                ) : null}
                <Text
                  style={[styles.heroTitle, photoUri != null && styles.heroTitleCompact]}
                  accessibilityLiveRegion="polite"
                >
                  {photoUri ? "Ảnh đã sẵn sàng!" : "Chụp ảnh nơi này nhé!"}
                </Text>
                <Text style={styles.heroSub}>
                  {photoUri
                    ? "Chạm ảnh để xem lớn, hoặc chụp lại nếu chưa ưng nhé."
                    : "Ảnh thật giúp mọi người dễ nhận ra WC hơn. Không bắt buộc — bỏ qua cũng được nhé."}
                </Text>
              </View>

              {photoUri ? (
                <>
                  <View style={styles.photoCard}>
                    <TouchableOpacity
                      onPress={() => setPreviewOpen(true)}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel="Phóng to ảnh đã chụp"
                      style={styles.photoFrame}
                    >
                      <CachedImage
                        source={{ uri: photoUri }}
                        style={styles.photoPreview}
                      />
                      <View style={styles.photoZoom}>
                        <ArtIcon name="search" size={14} />
                        <Text style={styles.photoZoomText}>Chạm để xem lớn</Text>
                      </View>
                    </TouchableOpacity>
                    <View style={styles.photoActions}>
                      <TouchableOpacity
                        onPress={() => pickPhoto("camera")}
                        disabled={compressing}
                        activeOpacity={0.8}
                        style={[styles.photoAction, compressing && styles.dim]}
                        accessibilityRole="button"
                        accessibilityLabel="Chụp lại"
                        accessibilityState={{ disabled: compressing }}
                      >
                        <ArtIcon name="camera" size={20} />
                        <Text style={styles.photoActionText}>Chụp lại</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => pickPhoto("library")}
                        disabled={compressing}
                        activeOpacity={0.8}
                        style={[styles.photoAction, compressing && styles.dim]}
                        accessibilityRole="button"
                        accessibilityLabel="Chọn ảnh khác từ thư viện"
                        accessibilityState={{ disabled: compressing }}
                      >
                        <ArtIcon name="gallery" size={20} />
                        <Text style={styles.photoActionText}>Thư viện</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setPhotoUri(null);
                          setPreviewOpen(false);
                        }}
                        activeOpacity={0.8}
                        style={[styles.photoAction, styles.photoActionDanger]}
                        accessibilityRole="button"
                        accessibilityLabel="Xoá ảnh"
                      >
                        <XMark size={12} color={colors.errorText} />
                        <Text
                          style={[
                            styles.photoActionText,
                            styles.photoActionDangerText,
                          ]}
                        >
                          Xoá ảnh
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  {compressing ? (
                    <View style={styles.busyNote} accessibilityLiveRegion="polite">
                      <ActivityIndicator size="small" color={colors.primaryDark} />
                      <Text style={styles.busyNoteText}>Đang xử lý ảnh…</Text>
                    </View>
                  ) : null}
                </>
              ) : (
                <>
                  <View style={styles.photoOptions}>
                    <TouchableOpacity
                      onPress={() => pickPhoto("camera")}
                      disabled={compressing}
                      activeOpacity={0.85}
                      style={[styles.photoOption, compressing && styles.dim]}
                      accessibilityRole="button"
                      accessibilityLabel="Chụp ảnh"
                      accessibilityHint="Mở camera và chụp ngay"
                      accessibilityState={{ disabled: compressing, busy: compressing }}
                    >
                      <View
                        style={[
                          styles.photoOptionIcon,
                          { backgroundColor: colors.accentSoft },
                        ]}
                      >
                        <ArtIcon name="camera" size={32} />
                      </View>
                      <View style={styles.photoOptionTexts}>
                        <Text style={styles.photoOptionTitle}>Chụp ảnh</Text>
                        <Text style={styles.photoOptionSub}>
                          Mở camera và chụp ngay
                        </Text>
                      </View>
                      <View style={styles.photoOptionChevron}>
                        <Chevron
                          direction="right"
                          size={9}
                          color={colors.primaryDark}
                        />
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => pickPhoto("library")}
                      disabled={compressing}
                      activeOpacity={0.85}
                      style={[styles.photoOption, compressing && styles.dim]}
                      accessibilityRole="button"
                      accessibilityLabel="Chọn từ thư viện"
                      accessibilityHint="Chọn ảnh có sẵn trong máy"
                      accessibilityState={{ disabled: compressing, busy: compressing }}
                    >
                      <View
                        style={[
                          styles.photoOptionIcon,
                          { backgroundColor: colors.skySoft },
                        ]}
                      >
                        <ArtIcon name="gallery" size={32} />
                      </View>
                      <View style={styles.photoOptionTexts}>
                        <Text style={styles.photoOptionTitle}>Thư viện</Text>
                        <Text style={styles.photoOptionSub}>
                          Chọn ảnh có sẵn trong máy
                        </Text>
                      </View>
                      <View style={styles.photoOptionChevron}>
                        <Chevron
                          direction="right"
                          size={9}
                          color={colors.primaryDark}
                        />
                      </View>
                    </TouchableOpacity>
                  </View>
                  {compressing ? (
                    <View style={styles.busyNote} accessibilityLiveRegion="polite">
                      <ActivityIndicator size="small" color={colors.primaryDark} />
                      <Text style={styles.busyNoteText}>Đang xử lý ảnh…</Text>
                    </View>
                  ) : null}
                </>
              )}
            </>
          ) : step === 1 ? (
            <>
              <View style={styles.stepHead}>
                <View
                  style={[
                    styles.stepHeadIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <ArtIcon name="pin" size={26} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.stepTitle} accessibilityLiveRegion="polite">
                    WC này ở đâu nhỉ?
                  </Text>
                  <Text style={styles.stepSub}>
                    Đặt tên dễ nhớ và ghim vị trí để mọi người tìm thấy nhé.
                  </Text>
                </View>
              </View>

              <View style={styles.field}>
                <View style={styles.labelWrap}>
                  <Text style={styles.fieldLabel}>
                    Tên địa điểm <Text style={styles.required}>*</Text>
                  </Text>
                </View>
                <TextInput
                  ref={nameRef}
                  style={[
                    styles.input,
                    focusedField === "name" && styles.inputFocused,
                    nameError != null && styles.inputError,
                  ]}
                  placeholder="VD: WC công viên 23/9"
                  placeholderTextColor={colors.muted}
                  value={name}
                  onChangeText={(t) => {
                    if (nameError) setNameError(null);
                    setName(t);
                  }}
                  onFocus={() => setFocusedField("name")}
                  onBlur={() =>
                    setFocusedField((f) => (f === "name" ? null : f))
                  }
                  maxLength={120}
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => addressRef.current?.focus()}
                  accessibilityLabel="Tên địa điểm, bắt buộc"
                />
                {nameError != null ? <ErrorNote text={nameError} /> : null}
              </View>

              <View style={styles.field}>
                <View style={styles.labelWrap}>
                  <Text style={styles.fieldLabel}>
                    Địa chỉ <Text style={styles.required}>*</Text>
                  </Text>
                </View>
                <TextInput
                  ref={addressRef}
                  style={[
                    styles.input,
                    focusedField === "address" && styles.inputFocused,
                    addressError != null && styles.inputError,
                  ]}
                  placeholder="Số nhà, đường, phường..."
                  placeholderTextColor={colors.muted}
                  value={address}
                  onChangeText={onAddressChange}
                  onFocus={() => setFocusedField("address")}
                  onBlur={() =>
                    setFocusedField((f) => (f === "address" ? null : f))
                  }
                  maxLength={255}
                  returnKeyType="done"
                  onSubmitEditing={() => Keyboard.dismiss()}
                  accessibilityLabel="Địa chỉ, bắt buộc"
                />
                {addressError != null ? (
                  <ErrorNote text={addressError} />
                ) : null}

                {address.trim().length >= 2 &&
                (suggLoading || suggestions.length > 0 || suggError) ? (
                  <View style={styles.suggBox}>
                    {suggestions.length === 0 && suggLoading ? (
                      <View style={styles.suggState}>
                        <ActivityIndicator
                          size="small"
                          color={colors.primaryDark}
                        />
                        <Text style={styles.suggStateText}>
                          Đang tìm địa chỉ…
                        </Text>
                      </View>
                    ) : null}
                    {suggestions.length === 0 && !suggLoading && suggError ? (
                      <View style={styles.suggState}>
                        <Text style={styles.suggStateText}>
                          Không tìm thấy địa chỉ phù hợp — thử nhập chi tiết hơn
                          hoặc dùng vị trí hiện tại.
                        </Text>
                      </View>
                    ) : null}
                    {suggestions.map((s, i) => (
                      <TouchableOpacity
                        key={`${s.placeId}-${i}`}
                        style={[
                          styles.suggRow,
                          i > 0 && styles.suggRowDivider,
                        ]}
                        activeOpacity={0.7}
                        onPress={() => pickSuggestion(s)}
                        accessibilityRole="button"
                        accessibilityLabel={`${s.label}${s.full && s.full !== s.label ? `, ${s.full}` : ""}`}
                      >
                        <View style={styles.suggIcon}>
                          <ArtIcon name="pin" size={18} />
                        </View>
                        <View style={styles.suggTexts}>
                          <Text style={styles.suggPrimary} numberOfLines={1}>
                            {s.label}
                          </Text>
                          {s.full && s.full !== s.label ? (
                            <Text style={styles.suggSecondary} numberOfLines={2}>
                              {s.full}
                            </Text>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}

                {resolving ? (
                  <View
                    style={[styles.statusBox, styles.statusBoxInfo]}
                    accessibilityLiveRegion="polite"
                  >
                    <ActivityIndicator
                      size="small"
                      color={colors.primaryDark}
                    />
                    <Text style={styles.statusTextInfo}>
                      Đang xác định vị trí…
                    </Text>
                  </View>
                ) : picked ? (
                  <View
                    style={[styles.statusBox, styles.statusBoxOk]}
                    accessibilityLiveRegion="polite"
                  >
                    <View
                      style={styles.statusCheck}
                      accessible={false}
                      importantForAccessibility="no"
                    >
                      <Text style={styles.statusCheckText}>✓</Text>
                    </View>
                    <Text style={styles.statusTextOk}>
                      Đã ghim vị trí trên bản đồ
                    </Text>
                  </View>
                ) : (
                  <View
                    style={[styles.statusBox, styles.statusBoxWarn]}
                    accessibilityLiveRegion="polite"
                  >
                    <Text style={styles.statusTextWarn}>
                      Chưa ghim vị trí — chọn gợi ý bên trên hoặc dùng vị trí
                      hiện tại.
                    </Text>
                  </View>
                )}

                <TouchableOpacity
                  onPress={useCurrentLocation}
                  disabled={locating}
                  activeOpacity={0.8}
                  style={styles.gpsCard}
                  accessibilityRole="button"
                  accessibilityLabel={
                    locating ? "Đang định vị" : "Dùng vị trí hiện tại"
                  }
                  accessibilityHint="Tự điền địa chỉ quanh bạn"
                  accessibilityState={{ disabled: locating, busy: locating }}
                >
                  <View style={styles.gpsIcon}>
                    {locating ? (
                      <ActivityIndicator
                        size="small"
                        color={colors.primaryDark}
                      />
                    ) : (
                      <ArtIcon name="locate" size={22} />
                    )}
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.gpsTitle}>
                      {locating ? "Đang định vị…" : "Dùng vị trí hiện tại"}
                    </Text>
                    <Text style={styles.gpsSub}>Tự điền địa chỉ quanh bạn</Text>
                  </View>
                  <Chevron
                    direction="right"
                    size={10}
                    color={colors.primaryDark}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.typeSection}>
                <View style={styles.typeHead}>
                  <Text style={styles.fieldLabel}>Loại nơi</Text>
                  <Text style={styles.typeHint}>Chọn 1 loại phù hợp nhất</Text>
                </View>
                <View style={styles.typeGrid}>
                  {TYPES.map((tp) => {
                    const active = type.value === tp.value;
                    return (
                      <TouchableOpacity
                        key={tp.value}
                        onPress={() => setType(tp)}
                        activeOpacity={0.8}
                        style={[styles.typeTile, active && styles.typeTileOn]}
                        accessibilityRole="button"
                        accessibilityLabel={tp.label}
                        accessibilityState={{ selected: active }}
                      >
                        <View
                          style={[
                            styles.typeIcon,
                            { backgroundColor: TYPE_TINTS[tp.value] },
                          ]}
                        >
                          <TypeIcon value={tp.value} size={24} />
                          {active ? (
                            <View
                              style={styles.typeCheck}
                              accessible={false}
                              importantForAccessibility="no"
                            >
                              <Text style={styles.typeCheckText}>✓</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text
                          style={[
                            styles.typeLabel,
                            active && styles.typeLabelOn,
                          ]}
                          numberOfLines={2}
                        >
                          {tp.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </>
          ) : (
            <>
              <View style={styles.stepHead}>
                <View
                  style={[
                    styles.stepHeadIcon,
                    { backgroundColor: colors.sunny },
                  ]}
                >
                  <ArtIcon name="star" size={26} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.stepTitle} accessibilityLiveRegion="polite">
                    Thêm chi tiết nhé?
                  </Text>
                  <Text style={styles.stepSub}>
                    Càng đầy đủ càng dễ tìm — bỏ trống cũng không sao.
                  </Text>
                </View>
              </View>

              <View style={styles.reviewCard}>
                <View style={styles.reviewTop}>
                  <View style={styles.reviewThumbWrap}>
                    {photoUri ? (
                      <CachedImage
                        source={{ uri: photoUri }}
                        style={styles.reviewThumb}
                      />
                    ) : (
                      <View style={styles.reviewThumbEmpty}>
                        <ArtIcon name="checkin" size={30} />
                      </View>
                    )}
                  </View>
                  <View style={styles.reviewTexts}>
                    <Text style={styles.reviewOverline}>WC bạn đang thêm</Text>
                    <Text style={styles.reviewName} numberOfLines={2}>
                      {displayName}
                    </Text>
                    <Text style={styles.reviewAddr} numberOfLines={2}>
                      {displayAddress}
                    </Text>
                  </View>
                </View>
                <View style={styles.reviewBottom}>
                  <View style={styles.reviewTypeChip}>
                    <TypeIcon value={type.value} size={18} />
                    <Text style={styles.reviewTypeText} numberOfLines={1}>
                      {type.label}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      if (!save.isPending) goStep(1);
                    }}
                    activeOpacity={0.8}
                    style={styles.reviewEditBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Sửa tên, địa chỉ hoặc loại nơi"
                    accessibilityState={{ disabled: save.isPending }}
                  >
                    <Text style={styles.reviewEditText}>Sửa</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Dành cho ai?</Text>
                <View style={styles.segmentRow}>
                  {GENDERS.map((g) => {
                    const active = gender === g.value;
                    return (
                      <TouchableOpacity
                        key={g.value}
                        onPress={() =>
                          setGender(active ? null : g.value)
                        }
                        activeOpacity={0.8}
                        style={[styles.segment, active && styles.segmentOn]}
                        accessibilityRole="button"
                        accessibilityLabel={g.label}
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            active && styles.segmentTextOn,
                          ]}
                          numberOfLines={1}
                        >
                          {active ? "✓ " : ""}
                          {g.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Chi phí</Text>
                <View style={styles.segmentRow}>
                  {[
                    { label: "Miễn phí", value: true },
                    { label: "Có phí", value: false },
                  ].map((o) => {
                    const active = isFree === o.value;
                    return (
                      <TouchableOpacity
                        key={o.label}
                        onPress={() =>
                          setIsFree((cur) =>
                            cur === o.value ? null : o.value,
                          )
                        }
                        activeOpacity={0.8}
                        style={[styles.segment, active && styles.segmentOn]}
                        accessibilityRole="button"
                        accessibilityLabel={o.label}
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            active && styles.segmentTextOn,
                          ]}
                          numberOfLines={1}
                        >
                          {active ? "✓ " : ""}
                          {o.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View
                style={styles.sectionCard}
                onLayout={(e) => {
                  hoursCardY.current = e.nativeEvent.layout.y;
                }}
              >
                <Text style={styles.sectionTitle}>Giờ mở cửa</Text>
                <TouchableOpacity
                  onPress={() => {
                    const next = !isOpen24h;
                    setIsOpen24h(next);
                    if (next) {
                      setOpenTime("");
                      setCloseTime("");
                      setHoursError(null);
                      setPickerFor(null);
                    }
                  }}
                  activeOpacity={0.85}
                  style={[styles.toggleRow, isOpen24h && styles.toggleRowOn]}
                  accessibilityRole="button"
                  accessibilityLabel="Mở cửa 24/7"
                  accessibilityState={{ selected: isOpen24h }}
                >
                  <View
                    style={[
                      styles.toggleIcon,
                      isOpen24h && styles.toggleIconOn,
                    ]}
                  >
                    <ClockGlyph
                      size={18}
                      color={isOpen24h ? colors.surface : colors.primaryDark}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Text
                      style={[
                        styles.toggleTitle,
                        isOpen24h && styles.toggleTitleOn,
                      ]}
                    >
                      Mở cửa 24/7
                    </Text>
                    <Text style={styles.toggleSub}>
                      Mở cả ngày, không nghỉ
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.toggleCheck,
                      isOpen24h && styles.toggleCheckOn,
                    ]}
                    accessible={false}
                    importantForAccessibility="no"
                  >
                    {isOpen24h ? (
                      <Text style={styles.toggleCheckMark}>✓</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>

                {isOpen24h ? (
                  <Text style={styles.hoursHint}>
                    Đang mở cả ngày (24/7). Bỏ chọn để nhập giờ mở / đóng.
                  </Text>
                ) : (
                  <>
                    <View style={styles.hoursRow}>
                      <View style={styles.hoursCol}>
                        <Text style={styles.hoursLabel}>Giờ mở</Text>
                        <View
                          style={[
                            styles.timeField,
                            pickerFor === "open" && styles.timeFieldActive,
                            hoursError != null && styles.timeFieldError,
                          ]}
                        >
                          <TouchableOpacity
                            style={styles.timePick}
                            activeOpacity={0.7}
                            onPress={() =>
                              setPickerFor((cur) =>
                                cur === "open" ? null : "open",
                              )
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Giờ mở cửa, ${openTime || "chưa đặt"}`}
                          >
                            <Text
                              style={[
                                styles.timeValue,
                                !openTime && styles.timePlaceholder,
                              ]}
                              numberOfLines={1}
                            >
                              {openTime || "Chưa đặt"}
                            </Text>
                          </TouchableOpacity>
                          {openTime ? (
                            <TouchableOpacity
                              style={styles.timeClearBtn}
                              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                              onPress={() => {
                                setOpenTime("");
                                setHoursError(null);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel="Xoá giờ mở"
                            >
                              <XMark size={10} color={colors.muted} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                      <View style={styles.hoursCol}>
                        <Text style={styles.hoursLabel}>Giờ đóng</Text>
                        <View
                          style={[
                            styles.timeField,
                            pickerFor === "close" && styles.timeFieldActive,
                            hoursError != null && styles.timeFieldError,
                          ]}
                        >
                          <TouchableOpacity
                            style={styles.timePick}
                            activeOpacity={0.7}
                            onPress={() =>
                              setPickerFor((cur) =>
                                cur === "close" ? null : "close",
                              )
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Giờ đóng cửa, ${closeTime || "chưa đặt"}`}
                          >
                            <Text
                              style={[
                                styles.timeValue,
                                !closeTime && styles.timePlaceholder,
                              ]}
                              numberOfLines={1}
                            >
                              {closeTime || "Chưa đặt"}
                            </Text>
                          </TouchableOpacity>
                          {closeTime ? (
                            <TouchableOpacity
                              style={styles.timeClearBtn}
                              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                              onPress={() => {
                                setCloseTime("");
                                setHoursError(null);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel="Xoá giờ đóng"
                            >
                              <XMark size={10} color={colors.muted} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    </View>
                    {pickerFor != null ? (
                      <>
                        <DateTimePicker
                          value={timePickerValue(
                            pickerFor === "open" ? openTime : closeTime,
                            pickerFor === "open" ? 7 : 22,
                          )}
                          mode="time"
                          is24Hour
                          display="default"
                          onChange={(event, date) => {
                            // Android: hộp thoại tự đóng, event.type = "set" | "dismissed".
                            if (Platform.OS !== "ios") setPickerFor(null);
                            if (event.type === "set" && date) {
                              const v = toHHMM(date);
                              if (pickerFor === "open") setOpenTime(v);
                              else setCloseTime(v);
                              setHoursError(null);
                            }
                          }}
                        />
                        {Platform.OS === "ios" ? (
                          <TouchableOpacity
                            style={styles.iosPickerDone}
                            onPress={() => setPickerFor(null)}
                            accessibilityRole="button"
                            accessibilityLabel="Xong chọn giờ"
                          >
                            <Text style={styles.iosPickerDoneText}>Xong</Text>
                          </TouchableOpacity>
                        ) : null}
                      </>
                    ) : null}
                    <Text
                      style={[
                        styles.hoursHint,
                        hoursError != null && styles.hoursHintError,
                      ]}
                      accessibilityLiveRegion={
                        hoursError != null ? "polite" : "none"
                      }
                    >
                      {hoursError ??
                        "Chạm để chọn giờ (24h). Bỏ trống nếu không rõ."}
                    </Text>
                  </>
                )}
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Tiện ích</Text>
                <View style={styles.featureGrid}>
                  {FEATURE_KEYS.map((f) => {
                    const on = !!features[f.key];
                    return (
                      <TouchableOpacity
                        key={f.key}
                        onPress={() => toggleFeature(f.key)}
                        activeOpacity={0.8}
                        style={[
                          styles.featureTile,
                          on && styles.featureTileOn,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={f.label}
                        accessibilityState={{ selected: on }}
                      >
                        <View
                          style={[
                            styles.featureCheck,
                            on && styles.featureCheckOn,
                          ]}
                          accessible={false}
                          importantForAccessibility="no"
                        >
                          {on ? (
                            <Text style={styles.featureCheckMark}>✓</Text>
                          ) : null}
                        </View>
                        <Text
                          style={[
                            styles.featureText,
                            on && styles.featureTextOn,
                          ]}
                        >
                          {f.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Ghi chú thêm</Text>
                <TextInput
                  style={[
                    styles.contentInput,
                    focusedField === "content" && styles.inputFocused,
                  ]}
                  placeholder="VD: Sạch sẽ, có vòi xịt, có giấy..."
                  placeholderTextColor={colors.muted}
                  value={content}
                  onChangeText={setContent}
                  onFocus={() => setFocusedField("content")}
                  onBlur={() =>
                    setFocusedField((f) => (f === "content" ? null : f))
                  }
                  multiline
                  maxLength={5000}
                  accessibilityLabel="Ghi chú thêm, tùy chọn"
                />
              </View>
            </>
          )}
        </Animated.View>
      </ScrollView>

      {/* Sticky CTA thumb-zone theo từng bước. */}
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
        {step === 0 ? (
          <PrimaryPill
            label="Tiếp tục"
            onPress={advanceFromPhoto}
            accessibilityLabel="Tiếp tục tới bước thông tin"
          />
        ) : step === 1 ? (
          <View style={styles.footerRow}>
            <TouchableOpacity
              onPress={() => goStep(0)}
              activeOpacity={0.8}
              style={styles.ghostBtn}
              accessibilityRole="button"
              accessibilityLabel="Quay lại bước ảnh"
            >
              <Text style={styles.ghostBtnText}>Quay lại</Text>
            </TouchableOpacity>
            <PrimaryPill
              label="Tiếp tục"
              onPress={advanceFromInfo}
              accessibilityLabel="Tiếp tục tới bước chi tiết"
              style={styles.flex}
            />
          </View>
        ) : (
          <ArtButton
            art={save.isPending ? "checkinSaveBusy" : "checkinSave"}
            onPress={() => !save.isPending && save.mutate()}
            disabled={save.isPending}
            accessibilityLabel="Lưu check-in"
            fluid
          />
        )}
      </View>

      {photoUri ? (
        <PhotoLightbox
          visible={previewOpen}
          urls={[photoUri]}
          index={0}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

// Thanh tiến trình 3 bước dạng pill: bước hiện tại nổi bật, bước đã qua
// bấm lại được, bước chưa tới bị khóa tới khi hoàn tất bước trước.
function StepPills({
  step,
  maxStep,
  onSelect,
  leftInset,
  rightInset,
}: {
  step: StepIndex;
  maxStep: StepIndex;
  onSelect: (i: StepIndex) => void;
  leftInset: number;
  rightInset: number;
}) {
  return (
    <View
      style={[
        stepStyles.row,
        {
          paddingLeft: spacing.lg + leftInset,
          paddingRight: spacing.lg + rightInset,
        },
      ]}
    >
      {STEPS.map((s, i) => {
        const idx = i as StepIndex;
        const isCurrent = idx === step;
        const unlocked = idx <= maxStep;
        const visited = unlocked && !isCurrent;
        return (
          <TouchableOpacity
            key={s.key}
            onPress={() => {
              if (!isCurrent && unlocked) onSelect(idx);
            }}
            disabled={!unlocked}
            activeOpacity={0.75}
            style={[
              stepStyles.pill,
              visited && stepStyles.pillDone,
              isCurrent && stepStyles.pillCurrent,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Bước ${idx + 1}: ${s.label}${
              isCurrent
                ? ", đang ở bước này"
                : visited
                  ? ", đã xong"
                  : ", chưa mở"
            }`}
            accessibilityState={{ selected: isCurrent, disabled: !unlocked }}
          >
            <View
              style={[
                stepStyles.badge,
                (isCurrent || visited) && stepStyles.badgeOn,
              ]}
              accessible={false}
              importantForAccessibility="no"
            >
              <Text
                style={[
                  stepStyles.badgeNum,
                  (isCurrent || visited) && stepStyles.badgeNumOn,
                ]}
              >
                {visited ? "✓" : String(idx + 1)}
              </Text>
            </View>
            <Text
              style={[
                stepStyles.label,
                visited && stepStyles.labelDone,
                isCurrent && stepStyles.labelCurrent,
              ]}
              numberOfLines={1}
            >
              {s.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const stepStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    minWidth: 0,
  },
  pill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    height: 44,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: outline.white65,
    minWidth: 0,
  },
  pillDone: {
    backgroundColor: colors.accentSoft,
    borderColor: outline.aqua40,
  },
  pillCurrent: {
    backgroundColor: colors.surface,
    borderColor: colors.primaryDark,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.aqua,
    flexShrink: 0,
  },
  badgeOn: { backgroundColor: colors.primaryDark },
  badgeNum: {
    fontSize: 12,
    lineHeight: 14,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDeep,
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
  },
  badgeNumOn: {
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.surface,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
    includeFontPadding: false,
    textAlignVertical: "center",
    flexShrink: 1,
  },
  labelDone: {
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDeep,
  },
  labelCurrent: {
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.ink,
  },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1, minWidth: 0 },
  // Mảng màu pastel trang trí nền (không chặn chạm).
  blob: { position: "absolute", borderRadius: 999, opacity: 0.55 },
  blobAqua: {
    width: 240,
    height: 240,
    backgroundColor: colors.aqua,
    top: -96,
    right: -72,
  },
  blobMint: {
    width: 220,
    height: 220,
    backgroundColor: colors.mint,
    top: 252,
    left: -116,
  },
  blobSunny: {
    width: 200,
    height: 200,
    backgroundColor: colors.sunny,
    bottom: -80,
    right: -70,
  },
  // Màn ăn mừng: căn giữa + 2 CTA (peak-end rule).
  celeb: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  celebTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  celebDesc: {
    fontSize: 14,
    lineHeight: 22,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    textAlign: "center",
  },
  celebCtas: {
    width: "100%",
    maxWidth: 340,
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  celebPhotoError: {
    width: "100%",
    maxWidth: 340,
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger40,
  },
  celebPhotoErrorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  celebPhotoErrorIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  celebPhotoErrorTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.errorText,
  },
  celebPhotoErrorText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    fontWeight: "500",
    color: colors.body,
  },
  celebPhotoRetry: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  celebPhotoRetryText: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  celebReward: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    width: "100%",
    maxWidth: 340,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.sunny,
    borderWidth: 1,
    borderColor: colors.amberLine,
  },
  celebRewardIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  celebRewardTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  celebRewardSub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  title: {
    flex: 1,
    textAlign: "center",
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  body: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  // Bước 0 — Ảnh.
  heroWrap: {
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  heroTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.ink,
    textAlign: "center",
    marginTop: spacing.xs,
  },
  heroTitleCompact: { marginTop: spacing.sm },
  heroSub: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    textAlign: "center",
    paddingHorizontal: spacing.sm,
  },
  photoOptions: {
    marginTop: spacing.xs,
    gap: 10,
  },
  photoOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 82,
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  photoOptionIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  photoOptionTexts: { flex: 1, minWidth: 0 },
  photoOptionTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.ink,
  },
  photoOptionSub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    marginTop: 2,
  },
  photoOptionChevron: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  photoCard: {
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 10,
    ...shadow.card,
  },
  photoFrame: {
    width: "100%",
    height: 216,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    overflow: "hidden",
  },
  photoPreview: { width: "100%", height: "100%" },
  photoZoom: {
    position: "absolute",
    left: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: outline.white90,
  },
  photoZoomText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.primaryDeep,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  photoActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  photoAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    paddingHorizontal: 4,
  },
  photoActionText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.ink,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  photoActionDanger: {
    backgroundColor: colors.roseBg,
    borderColor: outline.danger45,
  },
  photoActionDangerText: { color: colors.errorText },
  busyNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 10,
  },
  busyNoteText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
  },
  dim: { opacity: 0.55 },
  // Đầu bước 1 / 2.
  stepHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: spacing.lg,
  },
  stepHeadIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  stepTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.ink,
  },
  stepSub: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    marginTop: 2,
  },
  // Bước 1 — Thông tin.
  field: { marginBottom: spacing.lg },
  labelWrap: { marginBottom: spacing.sm, marginLeft: 2 },
  fieldLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.ink,
    includeFontPadding: false,
  },
  required: {
    color: colors.errorText,
    fontFamily: fonts.bold,
    fontWeight: "700",
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    borderWidth: 2,
    borderColor: colors.line,
    borderRadius: 18,
    paddingHorizontal: spacing.lg,
    height: 54,
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  inputFocused: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface,
  },
  inputError: { borderColor: colors.error },
  errorNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger40,
  },
  errorNoteIcon: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.errorText,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  errorNoteIconText: {
    fontSize: 12,
    lineHeight: 14,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
  },
  errorNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.errorText,
  },
  // Dropdown gợi ý địa chỉ từ API tìm kiếm.
  suggBox: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  suggState: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  suggStateText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
  },
  suggRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 52,
  },
  suggRowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  suggIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  suggTexts: { flex: 1, minWidth: 0 },
  suggPrimary: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.ink,
  },
  suggSecondary: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    marginTop: 1,
  },
  // Banner trạng thái ghim vị trí.
  statusBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  statusBoxInfo: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.line,
  },
  statusBoxOk: {
    backgroundColor: colors.mintBg,
    borderColor: colors.mint,
  },
  statusBoxWarn: {
    backgroundColor: colors.amberBg,
    borderColor: colors.amberLine,
  },
  statusCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.okDark,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  statusCheckText: {
    fontSize: 11,
    lineHeight: 13,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
  },
  statusTextInfo: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
  },
  statusTextOk: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.okDark,
  },
  statusTextWarn: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.amber,
  },
  gpsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 58,
    marginTop: 10,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: outline.aqua35,
    backgroundColor: colors.accentSoft,
  },
  gpsIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  gpsTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDeep,
  },
  gpsSub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    marginTop: 1,
  },
  // Lưới loại nơi.
  typeSection: { marginTop: 2 },
  typeHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.sm,
    marginLeft: 2,
  },
  typeHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
  },
  typeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  typeTile: {
    flexBasis: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 58,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  typeTileOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.primaryDark,
  },
  typeIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  typeCheck: {
    position: "absolute",
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primaryDark,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  typeCheckText: {
    fontSize: 10,
    lineHeight: 11,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
  },
  typeLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fonts.medium,
    fontWeight: "500",
    color: colors.ink,
  },
  typeLabelOn: {
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDeep,
  },
  // Bước 2 — Chi tiết.
  reviewCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 12,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  reviewTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  reviewThumbWrap: {
    width: 60,
    height: 60,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    overflow: "hidden",
    flexShrink: 0,
  },
  reviewThumb: { width: "100%", height: "100%" },
  reviewThumbEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
  },
  reviewTexts: { flex: 1, minWidth: 0 },
  reviewOverline: {
    fontSize: 12,
    lineHeight: 15,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
  },
  reviewName: {
    fontSize: 16,
    lineHeight: 21,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.ink,
    marginTop: 1,
  },
  reviewAddr: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    marginTop: 1,
  },
  reviewBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  reviewTypeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
    flexShrink: 1,
    height: 32,
    paddingLeft: 7,
    paddingRight: 10,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
  },
  reviewTypeText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDeep,
    includeFontPadding: false,
    textAlignVertical: "center",
    flexShrink: 1,
  },
  reviewEditBtn: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: outline.aqua35,
    backgroundColor: colors.surfaceTint,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  reviewEditText: {
    fontSize: 13,
    lineHeight: 16,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDark,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  sectionCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: 14,
    marginBottom: spacing.md,
    ...shadow.card,
  },
  sectionTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.ink,
    marginBottom: 10,
  },
  segmentRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  segment: {
    flex: 1,
    height: 48,
    paddingHorizontal: 6,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.primaryDark,
  },
  segmentText: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
  },
  segmentTextOn: {
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDeep,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 56,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
  },
  toggleRowOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.primaryDark,
  },
  toggleIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  toggleIconOn: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  toggleTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.ink,
  },
  toggleTitleOn: { color: colors.primaryDeep },
  toggleSub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    marginTop: 1,
  },
  toggleCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  toggleCheckOn: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  toggleCheckMark: {
    fontSize: 12,
    lineHeight: 14,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
  },
  hoursRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    marginTop: 10,
  },
  hoursCol: { flex: 1, minWidth: 0 },
  hoursLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
    marginBottom: 4,
    marginLeft: 4,
  },
  timeField: {
    flexDirection: "row",
    alignItems: "center",
    height: 54,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
  },
  timeFieldActive: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface,
  },
  timeFieldError: { borderColor: colors.error },
  timePick: {
    flex: 1,
    height: "100%",
    justifyContent: "center",
    paddingLeft: 12,
    paddingRight: 4,
  },
  timeValue: {
    fontSize: 16,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.ink,
    includeFontPadding: false,
  },
  timePlaceholder: {
    fontFamily: fonts.medium,
    fontWeight: "500",
    color: colors.muted,
  },
  timeClearBtn: {
    width: 36,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  iosPickerDone: {
    alignSelf: "flex-end",
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.sm,
  },
  iosPickerDoneText: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  hoursHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.body,
    marginTop: spacing.sm,
  },
  hoursHintError: {
    color: colors.errorText,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  featureTile: {
    flexBasis: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 48,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
  },
  featureTileOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.primaryDark,
  },
  featureCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  featureCheckOn: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  featureCheckMark: {
    fontSize: 11,
    lineHeight: 13,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
  },
  featureText: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.body,
  },
  featureTextOn: {
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDeep,
  },
  contentInput: {
    includeFontPadding: false,
    height: 104,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 14,
    textAlignVertical: "top",
    borderWidth: 2,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.surfaceTint,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    fontWeight: "400",
    color: colors.ink,
  },
  // Sticky CTA thumb-zone.
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: spacing.md,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -6 },
    elevation: 8,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  ghostBtn: {
    height: 56,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostBtnText: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDark,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  primaryBtn: {
    height: 56,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: 20,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  primaryBtnText: {
    fontSize: 16,
    lineHeight: 20,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.surface,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  primaryBtnArrow: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
