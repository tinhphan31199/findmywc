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
import { compressImageAsync } from "../utils/compressImage";
import { sanitizeText } from "../utils/validation";
import { CachedImage } from "../components/CachedImage";
import { PhotoLightbox } from "../components/PhotoLightbox";
import { PillButton } from "../components/ui";
import { XMark } from "../components/icons";
import { useMapStore } from "../stores/mapStore";
import { useHistory } from "../stores/history";
import { noti } from "../utils/noti";
import { colors, fonts, outline, spacing } from "../theme";
import {
  autocomplete as placesAutocomplete,
  placeDetails as fetchPlaceDetails,
  type PlaceSuggestion,
} from "../services/places";

// Label hiển thị + giá trị enum khớp BE ToiletType (gửi sai BE trả 422).
const TYPES = [
  { label: "Công cộng", value: "PUBLIC" },
  { label: "Quán cà phê", value: "CAFE" },
  { label: "Trung tâm thương mại", value: "MALL" },
  { label: "Cây xăng", value: "GAS_STATION" },
  { label: "Khác", value: "OTHER" },
] as const;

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

// getCurrentPositionAsync có thể treo vô hạn khi GPS chưa có fix -> race timeout.
const GPS_TIMEOUT_MS = 10000;
function getPositionWithTimeout() {
  return Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("GPS_TIMEOUT")), GPS_TIMEOUT_MS),
    ),
  ]);
}

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Màn check-in: chụp ảnh toilet -> nhập thông tin -> bấm Lưu.
export function CheckinScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const qc = useQueryClient();
  const userLocation = useMapStore((s) => s.userLocation);
  const center = useMapStore((s) => s.center);

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoType, setPhotoType] = useState("image/jpeg");
  const [compressing, setCompressing] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  // Autocomplete địa chỉ (Google Places): gợi ý khi gõ, chọn gợi ý thì lấy
  // toạ độ của địa điểm đó làm vị trí check-in (thay GPS).
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [suggLoading, setSuggLoading] = useState(false);
  const [suggError, setSuggError] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [picked, setPicked] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const pickedTextRef = useRef<string | null>(null);
  const searchSeq = useRef(0);
  const [type, setType] = useState<(typeof TYPES)[number]>(TYPES[0]);
  const [isFree, setIsFree] = useState<boolean | null>(null);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  // Khung giờ đóng/mở (24h): chọn qua time picker, gửi BE dạng "HH:MM-HH:MM".
  const [openTime, setOpenTime] = useState("");
  const [closeTime, setCloseTime] = useState("");
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<"open" | "close" | null>(null);
  // Tọa độ GPS tươi lấy lúc mở màn (ưu tiên hơn tâm bản đồ).
  const [gps, setGps] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  // Lightbox xem lại ảnh đã chụp trước khi lưu.
  const [previewOpen, setPreviewOpen] = useState(false);
  // Màn ăn mừng sau khi lưu thành công (Peak-End): thay vì toast khô + đóng.
  const [celebrate, setCelebrate] = useState<{
    id: string;
    photoFailed: boolean;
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

  const locateGps = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        noti(
          "Cần quyền vị trí",
          "Cho phép app dùng GPS để lấy tọa độ check-in.",
        );
        return;
      }
      const pos = await getPositionWithTimeout();
      const coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };
      setGps(coords);
      // Đo lại GPS nghĩa là bỏ ghim vị trí theo địa chỉ autocomplete.
      setPicked(null);
      // Đồng bộ vào store để bản đồ cũng biết vị trí mới.
      useMapStore.getState().setUserLocation(coords);
    } catch (e) {
      if (e instanceof Error && e.message === "GPS_TIMEOUT") {
        noti(
          "GPS chưa bắt được vị trí",
          "Ra nơi thoáng hơn hoặc kiểm tra GPS rồi bấm lấy lại vị trí.",
        );
      } else {
        noti("Chưa lấy được GPS", "Kiểm tra GPS rồi bấm lấy lại vị trí.");
      }
    } finally {
      setLocating(false);
    }
  };

  useEffect(() => {
    locateGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Gõ địa chỉ -> gọi Places autocomplete (debounce 350ms, bỏ kết quả cũ).
  // Text trùng địa chỉ vừa chọn thì không gọi lại.
  useEffect(() => {
    const q = address.trim();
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
    const seq = ++searchSeq.current;
    setSuggLoading(true);
    setSuggError(false);
    const timer = setTimeout(async () => {
      try {
        const st = useMapStore.getState();
        const bias = gps ?? st.userLocation ?? st.center;
        const list = await placesAutocomplete(q, bias?.latitude, bias?.longitude);
        if (searchSeq.current === seq) setSuggestions(list.slice(0, 5));
      } catch (e) {
        if (__DEV__) console.warn("[places] autocomplete lỗi:", e);
        if (searchSeq.current === seq) {
          setSuggestions([]);
          setSuggError(true);
        }
      } finally {
        if (searchSeq.current === seq) setSuggLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [address, gps]);

  // Sửa text sau khi đã chọn gợi ý -> bỏ toạ độ đã ghim (quay về GPS).
  const onAddressChange = (t: string) => {
    if (picked) setPicked(null);
    setAddress(t);
  };

  // Chọn gợi ý: điền địa chỉ đầy đủ + ghim toạ độ địa điểm đó cho check-in.
  const pickSuggestion = async (s: PlaceSuggestion) => {
    setSuggestions([]);
    setPickingId(s.placeId);
    try {
      const d = await fetchPlaceDetails(s.placeId);
      if (d.latitude == null || d.longitude == null) throw new Error("NO_COORDS");
      const text = d.address || s.description;
      pickedTextRef.current = text;
      setAddress(text);
      setPicked({ latitude: d.latitude, longitude: d.longitude });
    } catch {
      if (__DEV__) console.warn("[places] placeDetails lỗi cho", s.placeId);
      pickedTextRef.current = s.description;
      setAddress(s.description);
      noti(
        "Chưa lấy được toạ độ",
        "Địa chỉ đã điền, vị trí check-in sẽ dùng GPS hiện tại.",
      );
    } finally {
      setPickingId(null);
    }
  };

  // Bấm là mở thẳng camera / thư viện của thiết bị, không qua dialog trung gian.
  const pickPhoto = async (source: "camera" | "library") => {
    const asset = await (async () => {
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          noti(
            "Cần quyền camera",
            "Cho phép app dùng camera để chụp ảnh toilet.",
          );
          return null;
        }
        // Mở camera thiết bị.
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
        noti("Cần quyền thư viện", "Cho phép app truy cập ảnh.");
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
    if (!asset) return;
    // Nén + resize về JPEG trước khi preview/gửi: ảnh camera gốc 3-8MB
    // xuống còn vài trăm KB, đồng thời convert HEIC iPhone sang JPEG.
    setCompressing(true);
    try {
      const out = await compressImageAsync(
        asset.uri,
        asset.width,
        asset.height,
      );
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
      let openingHours: string | undefined;
      if (openRaw || closeRaw) {
        const po = parseHHMM(openRaw);
        const pc = parseHHMM(closeRaw);
        if (!po || !pc) throw new Error("BAD_HOURS");
        openingHours = `${po}-${pc}`;
      }
      // API lưu: POST /toilets với tọa độ GPS đang dùng.
      // Ưu tiên: toạ độ địa chỉ chọn từ autocomplete > GPS tươi vừa đo >
      // vị trí đã lưu trong store > tâm bản đồ.
      let coords = picked ?? gps ?? userLocation ?? center;
      if (!coords) {
        // Chưa có tọa độ nào: đo GPS ngay lúc bấm Lưu.
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") throw new Error("NO_LOCATION");
        let pos: Location.LocationObject;
        try {
          pos = await getPositionWithTimeout();
        } catch {
          throw new Error("NO_LOCATION");
        }
        coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        setGps(coords);
      }
      await ensureToken();
      const created = await toiletApi.create({
        name: cleanName,
        latitude: coords.latitude,
        longitude: coords.longitude,
        address: sanitizeText(address, 255) || undefined,
        type: type.value,
        is_free: isFree ?? undefined,
        features,
        opening_hours: openingHours,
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
      return { status: "saved", id: created.id } as const;
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["nearby"] });
      qc.invalidateQueries({ queryKey: ["me-stats"] });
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
      setCelebrate({ id: r.id, photoFailed: r.status !== "saved" });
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
      } else if (e instanceof Error && e.message === "NO_LOCATION") {
        noti(
          "Chưa có vị trí",
          "Bật GPS và bấm lấy lại vị trí rồi thử lại.",
        );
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
        <Text style={styles.celebEmoji}>🎉</Text>
        <Text style={styles.celebTitle}>Tuyệt vời!</Text>
        <Text style={styles.celebDesc}>
          +1 địa điểm mới cho cộng đồng 🎯{"\n"}
          {name.trim() || "WC mới"} đã lên bản đồ.
          {celebrate.photoFailed
            ? "\n(Ảnh tải lên thất bại — bạn có thể thêm lại ở màn chi tiết.)"
            : ""}
        </Text>
        <View style={styles.celebCtas}>
          <PillButton
            title="Xem WC vừa tạo →"
            onPress={() => {
              // Thay luôn màn check-in bằng Detail: back từ Detail về thẳng Main.
              navigation.replace("Detail", { id: celebrate.id });
            }}
          />
          <PillButton
            title="Xong"
            variant="ghost"
            onPress={() => navigation.goBack()}
          />
        </View>
      </View>
    );
  }

  const coordsReady = !!(picked ?? gps ?? userLocation ?? center);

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

      {/* Tiến trình 3 bước: bấm vào là nhảy tới section tương ứng. */}
      <StepPills
        photo={!!photoUri}
        location={!locating && coordsReady}
        info={
          name.trim() !== "" ||
          address.trim() !== "" ||
          type.value !== "PUBLIC" ||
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
              <TouchableOpacity
                // Mở camera và chỉ thay ảnh khi chụp xong ảnh mới —
                // hủy giữa chừng thì ảnh cũ vẫn còn.
                onPress={() => pickPhoto("camera")}
                disabled={compressing}
                style={styles.retakeBtn}
                activeOpacity={0.8}
              >
                <Text style={styles.retakeText}>📷 Chụp lại</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.photoEmpty}>
            <Text style={styles.photoEmoji}>📷</Text>
            <Text style={styles.photoHint}>
              Chụp ảnh toilet để mọi người dễ nhận biết
            </Text>
            <View style={styles.photoRow}>
              <TouchableOpacity
                style={styles.photoBtn}
                onPress={() => pickPhoto("camera")}
                activeOpacity={0.8}
                disabled={compressing}
              >
                <Text style={styles.photoBtnText}>
                  {compressing ? "Đang nén..." : "Chụp ảnh"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.photoBtn, styles.photoBtnGhost]}
                onPress={() => pickPhoto("library")}
                activeOpacity={0.8}
                disabled={compressing}
              >
                <Text style={styles.photoBtnGhostText}>Thư viện</Text>
              </TouchableOpacity>
            </View>
          </View>
          )}
        </View>

        <View
          onLayout={(e) => {
            sectionY.current.info = e.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.label}>Tên địa điểm</Text>
        <TextInput
          style={styles.input}
          placeholder="VD: WC công viên 23/9"
          placeholderTextColor={colors.muted}
          value={name}
          onChangeText={setName}
          maxLength={120}
        />

        <Text style={styles.label}>Địa chỉ</Text>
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
                Không tìm được gợi ý địa chỉ — bạn vẫn có thể nhập tay.
              </Text>
            ) : null}
            {suggestions.map((s) => (
              <TouchableOpacity
                key={s.placeId}
                style={styles.suggRow}
                activeOpacity={0.7}
                onPress={() => pickSuggestion(s)}
                disabled={pickingId != null}
              >
                <Text style={styles.suggPin}>📍</Text>
                <View style={styles.suggTexts}>
                  <Text style={styles.suggPrimary} numberOfLines={1}>
                    {pickingId === s.placeId ? "Đang lấy toạ độ…" : s.primary}
                  </Text>
                  {s.secondary ? (
                    <Text style={styles.suggSecondary} numberOfLines={1}>
                      {s.secondary}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            ))}
          </View>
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

        <Text style={styles.label}>Giá</Text>
        <View style={styles.chips}>
          {[
            { label: "Miễn phí", value: true },
            { label: "Có phí", value: false },
          ].map((o) => (
            <TouchableOpacity
              key={o.label}
              onPress={() => setIsFree(o.value)}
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
        <Text style={[styles.hoursHint, hoursError != null && styles.hoursHintError]}>
          {hoursError ?? "Chạm để chọn giờ mở / đóng (24h). Bỏ trống nếu không rõ giờ."}
        </Text>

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

        {/* Trạng thái vị trí: pill thân thiện thay cho tọa độ thô. */}
        <View
          style={styles.locBox}
          onLayout={(e) => {
            sectionY.current.location = e.nativeEvent.layout.y;
          }}
        >
          <View
            style={[
              styles.locPill,
              coordsReady && !locating && styles.locPillOk,
            ]}
          >
            <Text style={styles.locHint}>
              {locating
                ? "📡 Đang đo vị trí..."
                : picked
                  ? "📍 Vị trí check-in theo địa chỉ đã chọn"
                  : (gps ?? userLocation ?? center)
                    ? "📍 Đã ghim vị trí check-in"
                    : "📍 Chưa có vị trí"}
            </Text>
          </View>
          {!locating ? (
            <TouchableOpacity
              onPress={locateGps}
              hitSlop={8}
              style={styles.locRefreshBtn}
            >
              <Text style={styles.locRefresh}>Lấy lại vị trí</Text>
            </TouchableOpacity>
          ) : null}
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
        <TouchableOpacity
          style={[styles.saveBtn, save.isPending && styles.saveBtnDisabled]}
          onPress={() => !save.isPending && save.mutate()}
          activeOpacity={0.85}
        >
          <Text style={styles.saveText}>
            {save.isPending ? "Đang lưu..." : "🚀 Lưu check-in"}
          </Text>
        </TouchableOpacity>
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

// Tiến trình 3 bước check-in: bấm vào là nhảy tới section tương ứng.
// Trạng thái: xong (mint ✓) / đang làm (viền teal đậm) / chưa tới (xám).
function StepPills({
  photo,
  location,
  info,
  onPress,
  focusedKey,
}: {
  photo: boolean;
  location: boolean;
  info: boolean;
  onPress: (key: string) => void;
  focusedKey: string | null;
}) {
  // Thứ tự pill khớp DOM bên dưới: Ảnh -> Thông tin -> Vị trí.
  const steps = [
    { key: "photo", label: "Ảnh", done: photo },
    { key: "info", label: "Thông tin", done: info },
    { key: "location", label: "Vị trí", done: location },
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
  celebEmoji: { fontSize: 72 },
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
  photoEmoji: { fontSize: 40 },
  photoHint: { fontSize: 14, lineHeight: 20, color: colors.body, fontFamily: fonts.regular, textAlign: "center" },
  photoRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  photoBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 48,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: outline.white65,
  },
  photoBtnText: {
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  photoBtnGhost: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
  },
  photoBtnGhostText: {
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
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
  retakeBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  retakeText: { fontSize: 13, lineHeight: 18, fontWeight: "700", fontFamily: fonts.bold, color: colors.primaryDark },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    marginTop: spacing.sm,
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
  // Dropdown gợi ý địa chỉ Google Places.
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
  suggPin: { fontSize: 16, lineHeight: 22 },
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
  hoursInputError: { borderColor: colors.danger },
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
  hoursHintError: { color: colors.error, fontFamily: fonts.semiBold },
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
  saveBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: outline.white65,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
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
  locBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  locPill: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.amberBg,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
  },
  locPillOk: { backgroundColor: colors.accentSoft, borderColor: outline.aqua35 },
  locHint: { fontSize: 13, lineHeight: 18, fontFamily: fonts.semiBold, color: colors.body },
  locRefreshBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 8,
    flexShrink: 0,
  },
  locRefresh: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
});
