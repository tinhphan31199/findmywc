import { useEffect, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { ApiError } from "../services/api";
import { ensureToken } from "../services/session";
import { toiletApi } from "../services/toilets";
import { compressImageAsync } from "../utils/compressImage";
import { sanitizeText } from "../utils/validation";
import { CachedImage } from "../components/CachedImage";
import { useMapStore } from "../stores/mapStore";
import { useHistory } from "../stores/history";
import { colors, fonts, spacing } from "../theme";

// Label hiển thị + giá trị enum khớp BE ToiletType (gửi sai BE trả 422).
const TYPES = [
  { label: "Công cộng", value: "PUBLIC" },
  { label: "Quán cà phê", value: "CAFE" },
  { label: "Trung tâm thương mại", value: "MALL" },
  { label: "Trạm xăng", value: "GAS_STATION" },
  { label: "Khác", value: "OTHER" },
] as const;

const FEATURE_KEYS = [
  { key: "wheelchair", label: "Xe lăn" },
  { key: "baby_changing", label: "Thay tã" },
  { key: "bidet", label: "Vòi xịt" },
  { key: "shower", label: "Vòi sen" },
] as const;

interface Props {
  onClose: () => void;
}

// Màn check-in: chụp ảnh toilet -> nhập thông tin -> bấm Lưu.
export function CheckinScreen({ onClose }: Props) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const userLocation = useMapStore((s) => s.userLocation);
  const center = useMapStore((s) => s.center);

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoType, setPhotoType] = useState("image/jpeg");
  const [compressing, setCompressing] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]>(TYPES[0]);
  const [isFree, setIsFree] = useState<boolean | null>(null);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  // Tọa độ GPS tươi lấy lúc mở màn (ưu tiên hơn tâm bản đồ).
  const [gps, setGps] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);

  const locateGps = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Cần quyền vị trí",
          "Cho phép app dùng GPS để lấy tọa độ check-in.",
        );
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };
      setGps(coords);
      // Đồng bộ vào store để bản đồ cũng biết vị trí mới.
      useMapStore.getState().setUserLocation(coords);
    } catch {
      Alert.alert("Chưa lấy được GPS", "Kiểm tra GPS rồi bấm lấy lại vị trí.");
    } finally {
      setLocating(false);
    }
  };

  useEffect(() => {
    locateGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bấm là mở thẳng camera / thư viện của thiết bị, không qua dialog trung gian.
  const pickPhoto = async (source: "camera" | "library") => {
    const asset = await (async () => {
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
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
        Alert.alert("Cần quyền thư viện", "Cho phép app truy cập ảnh.");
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
      // API lưu: POST /toilets với tọa độ GPS đang dùng.
      // Ưu tiên: GPS tươi vừa đo > vị trí đã lưu trong store > tâm bản đồ.
      let coords = gps ?? userLocation ?? center;
      if (!coords) {
        // Chưa có tọa độ nào: đo GPS ngay lúc bấm Lưu.
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") throw new Error("NO_LOCATION");
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        setGps(coords);
      }
      await ensureToken();
      const created = await toiletApi.create({
        name: sanitizeText(name, 120) || undefined,
        latitude: coords.latitude,
        longitude: coords.longitude,
        address: sanitizeText(address, 255) || undefined,
        type: type.value,
        is_free: isFree ?? undefined,
        features,
      });
      if (photoUri) {
        try {
          await toiletApi.uploadPhoto(created.id, photoUri, photoType);
        } catch {
          // Toilet đã tạo, chỉ lỗi ảnh -> báo riêng, không fail cả check-in.
          Alert.alert(
            "Đã lưu toilet",
            "Thông tin đã lưu, nhưng ảnh tải lên thất bại. Bạn có thể thêm ảnh lại ở màn chi tiết.",
          );
          return "saved-photo-failed" as const;
        }
      }
      return "saved" as const;
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["nearby"] });
      useHistory
        .getState()
        .log(
          "checkin",
          `Check-in ${name.trim() || "toilet mới"}`,
          address.trim() || null,
        );
      if (r === "saved")
        Alert.alert("🎉 Tuyệt vời!", "Cảm ơn bạn đã check-in WC mới cho cộng đồng!");
      onClose();
    },
    onError: (e) => {
      if (e instanceof Error && e.message === "NO_LOCATION") {
        Alert.alert(
          "Chưa có vị trí",
          "Bật GPS và bấm lấy lại vị trí rồi thử lại.",
        );
      } else if (e instanceof ApiError && e.status === 409) {
        Alert.alert(
          "Gần đây đã có toilet",
          "Trong vòng 30m đã có toilet được ghi nhận. Bạn có thể qua đó check-in / thêm ảnh thay vì tạo mới.",
        );
      } else if (
        e instanceof ApiError &&
        (e.status === 422 || e.status === 400)
      ) {
        Alert.alert(
          "Thông tin chưa hợp lệ",
          "Kiểm tra lại tên, địa chỉ và vị trí rồi thử lại.",
        );
      } else {
        Alert.alert(
          "Lỗi",
          "Không lưu được. Kiểm tra mạng / đăng nhập rồi thử lại.",
        );
      }
    },
  });

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={onClose}
          hitSlop={12}
          style={styles.headerBtn}
        >
          <Text style={styles.headerX}>✕</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Check-in WC</Text>
        <View style={styles.headerBtn} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: 24 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Khung chụp ảnh */}
        {photoUri ? (
          <TouchableOpacity
            onPress={() => setPhotoUri(null)}
            activeOpacity={0.8}
          >
            <CachedImage source={{ uri: photoUri }} style={styles.photo} />
            <Text style={styles.retake}>Chạm vào ảnh để chụp lại ✕</Text>
          </TouchableOpacity>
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
          onChangeText={setAddress}
          maxLength={255}
        />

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

        <TouchableOpacity
          style={[styles.saveBtn, save.isPending && styles.saveBtnDisabled]}
          onPress={() => !save.isPending && save.mutate()}
          activeOpacity={0.85}
        >
          <Text style={styles.saveText}>
            {save.isPending ? "Đang lưu..." : "Lưu check-in"}
          </Text>
        </TouchableOpacity>
        <View style={styles.locBox}>
          <Text style={styles.locHint}>
            {locating
              ? "Đang lấy GPS..."
              : (gps ?? userLocation ?? center)
                ? `GPS: ${(gps ?? userLocation ?? center)!.latitude.toFixed(5)}, ${(gps ?? userLocation ?? center)!.longitude.toFixed(5)}`
                : "Chưa có vị trí"}
          </Text>
          <TouchableOpacity onPress={locateGps} disabled={locating} hitSlop={8}>
            <Text style={styles.locRefresh}>
              {locating ? "Đang đo..." : "Lấy lại vị trí"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: "#FFFFFF",
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  headerX: { fontSize: 22, lineHeight: 28, color: colors.primaryDark },
  title: {
    flex: 1,
    textAlign: "center",
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  body: { padding: 16, gap: 12 },
  photoEmpty: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "rgba(25,184,176,0.35)",
    borderRadius: 20,
    backgroundColor: "#F4FCFB",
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
    borderColor: "rgba(255,255,255,0.65)",
  },
  photoBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  photoBtnGhost: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.3)",
  },
  photoBtnGhostText: {
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  photo: { width: "100%", height: 220, borderRadius: 20 },
  retake: {
    fontSize: 12,
    color: colors.body,
    textAlign: "center",
    marginTop: 8,
  },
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
    borderColor: "#D9ECEA",
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    height: 52,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#D9ECEA",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  chipText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", fontSize: 14, lineHeight: 20, color: colors.body, fontFamily: fonts.semiBold },
  chipTextOn: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  saveBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.lg,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: "#fff",
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
  },
  locBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  locHint: { fontSize: 12, color: colors.body, flexShrink: 1 },
  locRefresh: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
});
