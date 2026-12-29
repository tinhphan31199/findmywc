import { Fragment, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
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
import { XMark } from "../components/icons";
import { useMapStore } from "../stores/mapStore";
import { useHistory } from "../stores/history";
import { noti } from "../utils/noti";
import { colors, fonts, outline, spacing } from "../theme";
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

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Màn check-in: chụp ảnh toilet -> nhập thông tin -> bấm Lưu.
export function CheckinScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const qc = useQueryClient();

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
  // Màn ăn mừng sau khi lưu thành công (Peak-End): thay vì toast khô + đóng.
  const [celebrate, setCelebrate] = useState<{
    id: string;
    photoFailed: boolean;
    pointsAwarded?: number;
    totalPoints?: number;
    levelName?: string;
  } | null>(null);
  // Scroll + vị trí Y từng section để bấm step là nhảy tới đúng chỗ.
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Record<string, number>>({});
  // Pill người dùng vừa bấm: highlight theo section đang xem thay vì
  // luôn highlight bước chưa xong đầu tiên.
  const [stepFocus, setStepFocus] = useState<string | null>(null);
  const scrollToSection = (key: string) => {
    setStepFocus(key);
    const y = sectionY.current[key];
    if (y == null) return;
    scrollRef.current?.scrollTo({ y: Math.max(y - 16, 0), animated: true });
  };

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
      const list = await searchAddress(q, bias);
      if (searchSeq.current !== seq) return;
      setSuggestions(list.slice(0, 5));
      setSuggLoading(false);
      if (list.length === 0) setSuggError(true);
    }, 500);
    return () => clearTimeout(timer);
  }, [address]);

  // Sửa text sau khi đã chọn gợi ý -> bỏ toạ độ đã chọn.
  const onAddressChange = (t: string) => {
    if (t !== pickedTextRef.current) {
      pickedTextRef.current = null;
      if (picked) setPicked(null);
    }
    setAddress(t);
  };

  const pickSuggestion = async (h: GeocodeHit) => {
    searchSeq.current++;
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
    const coords = await resolveHit(h);
    setResolving(false);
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

      searchSeq.current++;
      const hit = await reverseGeocode(coords.latitude, coords.longitude);
      const resolved = (hit?.full ?? "Vị trí hiện tại").slice(0, 255);
      pickedTextRef.current = resolved;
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
    setCompressing(true);
    try {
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
      setPhotoUri(out.uri);
      setPhotoType(out.mimeType);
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
      if (photoUri) {
        // Ảnh tải nền sau khi tạo WC: không bắt user ngồi chờ upload
        // xong mới thấy màn ăn mừng; lỗi ảnh báo riêng, WC vẫn đã lưu.
        const uri = photoUri;
        const mime = photoType;
        void toiletApi
          .uploadPhoto(created.id, uri, mime)
          .then(() => {
            qc.invalidateQueries({ queryKey: ["photos", created.id] });
            qc.invalidateQueries({ queryKey: ["me-stats"] });
          })
          .catch(() => {
            noti(
              "Ảnh chưa tải lên",
              "WC đã được lưu. Bạn có thể thêm lại ảnh ở màn chi tiết.",
            );
          });
      }
      return {
        status: "saved",
        id: created.id,
        gamification: created.gamification,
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
        photoFailed: r.status !== "saved",
        pointsAwarded: r.gamification?.points_awarded,
        totalPoints: r.gamification?.points,
        levelName: r.gamification?.level.name,
      });
    },
    onError: (e) => {
      if (e instanceof Error && e.message === "NO_NAME") {
        noti(
          "Thiếu tên địa điểm",
          "Nhập tên địa điểm (VD: WC công viên 23/9) rồi lưu lại nhé.",
        );
        scrollToSection("info");
      } else if (e instanceof Error && e.message === "BAD_HOURS") {
        setHoursError("Chọn đủ giờ mở và giờ đóng, hoặc bỏ trống cả hai.");
        scrollToSection("info");
      } else if (e instanceof Error && e.message === "NO_ADDRESS") {
        noti(
          "Chưa có vị trí",
          "Bấm \"Dùng vị trí hiện tại\" hoặc chọn địa chỉ từ danh sách gợi ý.",
        );
        scrollToSection("info");
      } else if (e instanceof ApiError && e.status === 409) {
        noti(
          "Gần đây đã có toilet",
          "Trong vòng 30m đã có toilet được ghi nhận. Bạn có thể qua đó check-in / thêm ảnh thay vì tạo mới.",
        );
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

  // Peak moment: ăn mừng toàn màn hình thay vì toast khô rồi đóng.
  if (celebrate) {
    return (
      <View style={[styles.root, styles.celeb, { paddingTop: insets.top }]}>
        <ArtTile source={CELEBRATE_ART.source} size={160} radius={52} />
        <Text style={styles.celebTitle}>Tuyệt vời!</Text>
        <Text style={styles.celebDesc}>
          +1 địa điểm mới cho cộng đồng 🎯{"\n"}
          {name.trim() || "WC mới"} đã lên bản đồ.
          {celebrate.photoFailed
            ? "\n(Ảnh tải lên thất bại — bạn có thể thêm lại ở màn chi tiết.)"
            : ""}
        </Text>
        {celebrate.pointsAwarded != null && celebrate.pointsAwarded > 0 ? (
          <View style={styles.celebReward}>
            <View style={styles.celebRewardIcon}>
              <ArtIcon name="star" size={24} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.celebRewardTitle}>
                +{celebrate.pointsAwarded} điểm đóng góp
              </Text>
              <Text style={styles.celebRewardSub}>
                {celebrate.levelName ? `Cấp ${celebrate.levelName}` : "Cảm ơn đóng góp của bạn"}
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
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={8}
          style={styles.headerBtn}
          accessibilityLabel="Đóng check-in"
        >
          <XMark size={16} color={colors.primaryDark} />
        </TouchableOpacity>
        <Text style={styles.title}>Check-in WC</Text>
        {/* Spacer trong suốt cùng khổ nút đóng để title luôn căn giữa. */}
        <View style={{ width: 44 }} />
      </View>

      {/* Tiến trình 2 bước: bấm vào là nhảy tới section tương ứng. */}
      <StepPills
        photo={!!photoUri}
        info={
          name.trim() !== "" ||
          address.trim() !== "" ||
          type.value !== "PUBLIC" ||
          gender !== null ||
          content.trim() !== "" ||
          isOpen24h ||
          isFree !== null ||
          openTime.trim() !== "" ||
          closeTime.trim() !== "" ||
          Object.values(features).some(Boolean)
        }
        onPress={scrollToSection}
        focusedKey={stepFocus}
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.body,
          { paddingBottom: spacing.xl },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Khung chụp ảnh */}
        <View
          onLayout={(e) => {
            sectionY.current.photo = e.nativeEvent.layout.y;
          }}
        >
          {photoUri ? (
          <View>
            <TouchableOpacity
              onPress={() => setPreviewOpen(true)}
              activeOpacity={0.85}
              accessibilityLabel="Phóng to ảnh đã chụp"
            >
              <CachedImage source={{ uri: photoUri }} style={styles.photo} />
            </TouchableOpacity>
            <View style={styles.previewRow}>
              <Text style={styles.previewHint}>Chạm ảnh để xem lớn 🔍</Text>
              <ArtButton
                art="checkinRetake"
                // Mở camera và chỉ thay ảnh khi chụp xong ảnh mới —
                // hủy giữa chừng thì ảnh cũ vẫn còn.
                onPress={() => pickPhoto("camera")}
                disabled={compressing}
                accessibilityLabel="Chụp lại"
              />
            </View>
          </View>
        ) : (
          <View style={styles.photoEmpty}>
            <ArtTile source={CHECKIN_PHOTO_ART.source} size={112} radius={36} />
            <Text style={styles.photoHint}>
              Chụp ảnh toilet để mọi người dễ nhận biết
            </Text>
            <View style={styles.photoRow}>
              <ArtButton
                art={compressing ? "checkinPhotoBusy" : "checkinPhoto"}
                onPress={() => pickPhoto("camera")}
                disabled={compressing}
                accessibilityLabel="Chụp ảnh"
              />
              <ArtButton
                art="checkinLibrary"
                onPress={() => pickPhoto("library")}
                disabled={compressing}
                accessibilityLabel="Thư viện"
              />
            </View>
          </View>
          )}
        </View>

        <View
          onLayout={(e) => {
            sectionY.current.info = e.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.label}>
            Tên địa điểm <Text style={styles.required}>*</Text>
          </Text>
        <TextInput
          style={styles.input}
          placeholder="VD: WC công viên 23/9"
          placeholderTextColor={colors.muted}
          value={name}
          onChangeText={setName}
          maxLength={120}
        />

        <View style={styles.labelRow}>
          <Text style={[styles.label, styles.labelInline]}>
            Địa chỉ <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity
            onPress={useCurrentLocation}
            disabled={locating}
            style={[styles.gpsBtn, locating && styles.gpsBtnBusy]}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Dùng vị trí hiện tại"
          >
            <ArtIcon name="locate" size={16} />
            <Text style={styles.gpsBtnText}>
              {locating ? "Đang định vị…" : "Dùng vị trí hiện tại"}
            </Text>
          </TouchableOpacity>
        </View>
        <TextInput
          style={styles.input}
          placeholder="Số nhà, đường, phường..."
          placeholderTextColor={colors.muted}
          value={address}
          onChangeText={onAddressChange}
          maxLength={255}
        />
        {address.trim().length >= 2 &&
        (suggLoading || suggestions.length > 0 || suggError) ? (
          <View style={styles.suggBox}>
            {suggestions.length === 0 && suggLoading ? (
              <Text style={styles.suggLoading}>Đang tìm địa chỉ…</Text>
            ) : null}
            {suggestions.length === 0 && !suggLoading && suggError ? (
              <Text style={styles.suggLoading}>
                Không tìm thấy địa chỉ phù hợp — thử nhập chi tiết hơn.
              </Text>
            ) : null}
            {suggestions.map((s, i) => (
              <TouchableOpacity
                key={`${s.placeId}-${i}`}
                style={styles.suggRow}
                activeOpacity={0.7}
                onPress={() => pickSuggestion(s)}
              >
                <ArtIcon name="pin" size={16} />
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
          <Text style={styles.pickedHint}>Đang xác định vị trí…</Text>
        ) : picked ? (
          <Text style={styles.pickedHint}>✓ Đã ghim vị trí trên bản đồ</Text>
        ) : null}

        <Text style={styles.label}>Loại toilet</Text>
        <View style={styles.chips}>
          {TYPES.map((tp) => (
            <TouchableOpacity
              key={tp.value}
              onPress={() => setType(tp)}
              style={[styles.chip, type.value === tp.value && styles.chipOn]}
              activeOpacity={0.8}
            >
              <Text style={[styles.chipText, type.value === tp.value && styles.chipTextOn]}>
                {type.value === tp.value ? "✓ " : ""}
                {tp.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Giới tính</Text>
        <View style={styles.chips}>
          {GENDERS.map((g) => {
            const active = gender === g.value;
            return (
              <TouchableOpacity
                key={g.value}
                onPress={() => setGender(active ? null : g.value)}
                style={[styles.chip, active && styles.chipOn]}
                activeOpacity={0.8}
              >
                <Text style={[styles.chipText, active && styles.chipTextOn]}>
                  {active ? "✓ " : ""}
                  {g.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Giá</Text>
        <View style={styles.chips}>
          {[
            { label: "Miễn phí", value: true },
            { label: "Có phí", value: false },
          ].map((o) => (
            <TouchableOpacity
              key={o.label}
              onPress={() => setIsFree((cur) => (cur === o.value ? null : o.value))}
              style={[styles.chip, isFree === o.value && styles.chipOn]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.chipText,
                  isFree === o.value && styles.chipTextOn,
                ]}
              >
                {isFree === o.value ? "✓ " : ""}
                {o.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Giờ mở cửa</Text>
        <View style={styles.chips}>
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
            style={[styles.chip, isOpen24h && styles.chipOn]}
            activeOpacity={0.8}
            accessibilityLabel="Mở cửa 24/7"
            accessibilityState={{ selected: isOpen24h }}
          >
            <Text style={[styles.chipText, isOpen24h && styles.chipTextOn]}>
              {isOpen24h ? "✓ " : ""}
              Mở cửa 24/7
            </Text>
          </TouchableOpacity>
        </View>
        {isOpen24h ? (
          <Text style={styles.hoursHint}>
            Đang mở cả ngày (24/7). Bỏ chọn để nhập giờ mở / đóng.
          </Text>
        ) : (
          <>
            <View style={styles.hoursRow}>
              <TouchableOpacity
                style={[
                  styles.hoursField,
                  styles.hoursInput,
                  hoursError != null && styles.hoursInputError,
                ]}
                activeOpacity={0.7}
                onPress={() => setPickerFor("open")}
              >
                <Text style={openTime ? styles.hoursValue : styles.hoursPlaceholder}>
                  {openTime || "Mở · 07:00"}
                </Text>
                {openTime ? (
                  <TouchableOpacity
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    onPress={() => {
                      setOpenTime("");
                      setHoursError(null);
                    }}
                    accessibilityLabel="Xoá giờ mở"
                  >
                    <Text style={styles.hoursClear}>×</Text>
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
              <Text style={styles.hoursDash}>–</Text>
              <TouchableOpacity
                style={[
                  styles.hoursField,
                  styles.hoursInput,
                  hoursError != null && styles.hoursInputError,
                ]}
                activeOpacity={0.7}
                onPress={() => setPickerFor("close")}
              >
                <Text style={closeTime ? styles.hoursValue : styles.hoursPlaceholder}>
                  {closeTime || "Đóng · 22:00"}
                </Text>
                {closeTime ? (
                  <TouchableOpacity
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    onPress={() => {
                      setCloseTime("");
                      setHoursError(null);
                    }}
                    accessibilityLabel="Xoá giờ đóng"
                  >
                    <Text style={styles.hoursClear}>×</Text>
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            </View>
            {pickerFor != null ? (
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
            ) : null}
            <Text
              style={[styles.hoursHint, hoursError != null && styles.hoursHintError]}
            >
              {hoursError ?? "Chạm để chọn giờ mở / đóng (24h). Bỏ trống nếu không rõ giờ."}
            </Text>
          </>
        )}

        <Text style={styles.label}>Mô tả thêm (tùy chọn)</Text>
        <TextInput
          style={[styles.input, styles.contentInput]}
          placeholder="VD: Sạch sẽ, có vòi xịt, có giấy..."
          placeholderTextColor={colors.muted}
          value={content}
          onChangeText={setContent}
          multiline
          maxLength={5000}
        />

        <Text style={styles.label}>Tiện ích</Text>
        <View style={styles.chips}>
          {FEATURE_KEYS.map((f) => (
            <TouchableOpacity
              key={f.key}
              onPress={() => toggleFeature(f.key)}
              style={[styles.chip, features[f.key] && styles.chipOn]}
              activeOpacity={0.8}
            >
              <Text
                style={[styles.chipText, features[f.key] && styles.chipTextOn]}
              >
                {features[f.key] ? "✓ " : ""}
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        </View>
      </ScrollView>

      {/* Sticky CTA thumb-zone + lightbox xem lại ảnh. */}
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
        <ArtButton
          art={save.isPending ? "checkinSaveBusy" : "checkinSave"}
          onPress={() => !save.isPending && save.mutate()}
          disabled={save.isPending}
          accessibilityLabel="Lưu check-in"
          fluid
        />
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

// Tiến trình 2 bước check-in: bấm vào là nhảy tới section tương ứng.
// Trạng thái: xong (mint ✓) / đang làm (viền teal đậm) / chưa tới (xám).
function StepPills({
  photo,
  info,
  onPress,
  focusedKey,
}: {
  photo: boolean;
  info: boolean;
  onPress: (key: string) => void;
  focusedKey: string | null;
}) {
  // Thứ tự pill khớp DOM bên dưới: Ảnh -> Thông tin.
  const steps = [
    { key: "photo", label: "Ảnh", done: photo },
    { key: "info", label: "Thông tin", done: info },
  ];
  const currentIdx = steps.findIndex((s) => !s.done);
  // Bấm pill nào thì highlight pill đó; chưa bấm thì highlight bước
  // chưa hoàn thành đầu tiên.
  const activeKey = focusedKey ?? steps[currentIdx]?.key ?? null;
  return (
    <View style={stepStyles.row}>
      {steps.map((s, i) => {
        const isActive = activeKey === s.key;
        return (
          <Fragment key={s.key}>
            <TouchableOpacity
              onPress={() => onPress(s.key)}
              activeOpacity={0.7}
              style={[
                stepStyles.pill,
                s.done && stepStyles.pillDone,
                isActive && stepStyles.pillCurrent,
              ]}
              accessibilityLabel={`Tới bước ${s.label}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
            >
              <Text
                style={[
                  stepStyles.text,
                  s.done && stepStyles.textDone,
                  isActive && stepStyles.textCurrent,
                ]}
                numberOfLines={1}
              >
                {s.done ? "✓ " : `${i + 1} · `}{s.label}
              </Text>
            </TouchableOpacity>
            {i < steps.length - 1 && <View style={stepStyles.line} />}
          </Fragment>
        );
      })}
    </View>
  );
}

const stepStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    minWidth: 0,
  },
  pill: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 1,
    minWidth: 0,
  },
  pillDone: { backgroundColor: colors.accentSoft, borderColor: outline.aqua35 },
  pillCurrent: { borderWidth: 2, borderColor: colors.primaryDark },
  text: { fontSize: 12, lineHeight: 16, fontFamily: fonts.semiBold, color: colors.body },
  textDone: { color: colors.primaryDark, fontWeight: "700", fontFamily: fonts.bold },
  textCurrent: { color: colors.primaryDark, fontWeight: "800", fontFamily: fonts.extraBold },
  line: { flex: 1, height: 2, borderRadius: 1, backgroundColor: colors.aqua, minWidth: 8 },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  // Màn ăn mừng: căn giữa + 2 CTA (peak-end rule).
  celeb: {
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.md,
  },
  celebTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  celebDesc: {
    fontSize: 14,
    lineHeight: 22,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  celebCtas: { width: "100%", maxWidth: 340, gap: spacing.sm, marginTop: spacing.sm },
  celebReward: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    width: "100%",
    maxWidth: 340,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderRadius: 18,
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
    color: colors.body,
  },
  // Header hòa vào nền canvas (trong suốt, không viền) để đồng bộ
  // với StepPills + body bên dưới — nút X trắng vẫn nổi rõ.
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: "transparent",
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
  body: { padding: spacing.lg, gap: spacing.md },
  photoEmpty: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: outline.aqua35,
    borderRadius: 20,
    backgroundColor: colors.surfaceTint,
    padding: spacing.lg,
    alignItems: "center",
    gap: spacing.sm,
  },
  photoHint: { fontSize: 14, lineHeight: 20, color: colors.body, fontFamily: fonts.regular, textAlign: "center" },
  photoRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  photo: {
    width: "100%",
    height: 220,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  // Hàng dưới preview: hint xem lớn + nút chụp lại riêng (tránh mất ảnh
  // vì chạm nhầm — trước đây chạm ảnh là xóa luôn).
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: 8,
  },
  previewHint: { fontSize: 12, lineHeight: 16, color: colors.body, fontFamily: fonts.regular, flexShrink: 1 },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    marginTop: spacing.sm,
  },
  labelInline: { marginTop: 0 },
  required: {
    color: colors.errorText,
    fontFamily: fonts.bold,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  gpsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: outline.aqua35,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 44,
    paddingVertical: 6,
  },
  gpsBtnBusy: { opacity: 0.6 },
  gpsBtnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    height: 52,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  contentInput: {
    height: 104,
    paddingTop: 12,
    paddingBottom: 12,
    textAlignVertical: "top",
  },
  // Dropdown gợi ý địa chỉ từ API tìm kiếm.
  suggBox: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  suggLoading: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  suggRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  suggTexts: { flex: 1, minWidth: 0 },
  suggPrimary: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  suggSecondary: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  pickedHint: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  hoursRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  hoursInput: { flex: 1 },
  hoursField: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    height: 52,
    backgroundColor: colors.surface,
  },
  hoursValue: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  hoursPlaceholder: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  hoursClear: {
    fontSize: 18,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.muted,
  },
  hoursInputError: { borderColor: colors.error },
  hoursDash: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  hoursHint: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
    marginTop: 2,
  },
  hoursHintError: { color: colors.errorText, fontFamily: fonts.semiBold },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  chipText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", fontSize: 14, lineHeight: 20, color: colors.body, fontFamily: fonts.semiBold },
  chipTextOn: {
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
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
});
