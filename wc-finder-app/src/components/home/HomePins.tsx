import { memo, useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Marker } from "react-native-maps";
import { ToiletMarker } from "../ToiletMarker";
import { useMapStore } from "../../stores/mapStore";
import { colors, fonts, outline } from "../../theme";
import type { NearbyToilet } from "../../types";

// Android snapshot nội dung Marker thành bitmap. tracksViewChanges=true sẽ
// raster LẠI toàn bộ view marker mỗi frame khi kéo/zoom map — với hàng chục
// pin nhiều lớp view đây là nguồn jank chính (gfxinfo: slow draw commands).
// Chiến lược: freeze snapshot (tracksViewChanges=false) để pan/zoom chỉ kéo
// bitmap đã cache; mọi thay đổi hiển thị (selected/focused/tipped/scale/
// label/khoảng cách/màu trạng thái) được đưa vào React key ở HomeScreen để
// REMOUNT marker -> snapshot mới.
// QUAN TRỌNG: không freeze NGAY lúc mount. Trên máy thật, snapshot chụp
// trong storm mount (hàng trăm marker cùng lúc, map vừa init) có thể ra
// bitmap RỖNG và vì đã freeze nên không bao giờ vẽ lại -> marker tàng hình
// (vẫn bấm được). Vì vậy mount với tracksViewChanges=true, sau ~600ms nội
// dung vẽ xong mới đóng băng (useSnapshotFreeze). Remount do key cũng lặp
// lại chu kỳ live ngắn này.
export function useSnapshotFreeze(delayMs = 600): boolean {
  const [frozen, setFrozen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFrozen(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);
  return frozen;
}

// Chấm GPS: hình không bao giờ đổi -> freeze vĩnh viễn, vị trí do prop
// coordinate cập nhật native, không cần re-snapshot.
export const UserDot = memo(function UserDot({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  const frozen = useSnapshotFreeze();
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={!frozen}
      // Chấm GPS luôn nổi trên pin toilet (không là bị che "khuyết").
      zIndex={100}
    >
      {/* Padding trong suốt: native đo hụt thì ăn pixel trong suốt,
          không khuyết chấm GPS (đối xứng nên anchor vẫn trúng tâm). */}
      <View style={styles.dotPad}>
        <View style={styles.halo}>
          <View style={styles.ring}>
            <View style={styles.core}>
              <View style={styles.gloss} />
            </View>
          </View>
        </View>
      </View>
    </Marker>
  );
});

// Pin toilet: memo theo (toilet, selected, focused) nên bấm marker này
// chỉ vẽ lại đúng pin đó, các pin còn lại + chấm GPS giữ nguyên.
export const ToiletPin = memo(function ToiletPin({
  toilet: t,
  selected,
  focused,
  scale,
  tipped = false,
  onSelect,
}: {
  toilet: NearbyToilet;
  selected: boolean;
  focused: boolean;
  scale: number;
  tipped?: boolean;
  onSelect: (t: NearbyToilet) => void;
}) {
  const frozen = useSnapshotFreeze();
  return (
    <Marker
      coordinate={{ latitude: t.latitude, longitude: t.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      // Live ngắn để chụp snapshot rồi freeze; đổi trạng thái ->
      // HomeScreen đổi key -> remount (lặp lại chu kỳ live ngắn).
      tracksViewChanges={!frozen}
      // Không set title/description: bỏ callout native của marker.
      // Tên WC đã hiện qua tooltip overlay riêng trong HomeScreen.
      // Pin đang chọn/focus/đang có tooltip nổi lên trên cụm pin thường.
      zIndex={tipped ? 300 : selected || focused ? 200 : 2}
      onPress={() => onSelect(t)}
      onDeselect={() => useMapStore.getState().select(null)}
    >
      <ToiletMarker
        toilet={t}
        selected={selected}
        focused={focused}
        scale={scale}
        tipped={tipped}
      />
    </Marker>
  );
});

// Cụm marker zoom xa: 1 bubble đếm số WC gần nhau (do HomeScreen gom
// theo lưới toạ độ). Bấm bubble -> HomeScreen zoom tới tâm cụm.
export const ClusterPin = memo(function ClusterPin({
  latitude,
  longitude,
  count,
  onPress,
}: {
  latitude: number;
  longitude: number;
  count: number;
  onPress: () => void;
}) {
  const size = count >= 100 ? 60 : count >= 10 ? 52 : 44;
  const frozen = useSnapshotFreeze();
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      // Live ngắn rồi freeze; count đổi -> key đổi (HomeScreen) -> remount.
      tracksViewChanges={!frozen}
      zIndex={3}
      onPress={onPress}
    >
      <View
        accessibilityLabel={`Cụm ${count} nhà vệ sinh`}
        style={[styles.cluster, { width: size, height: size, borderRadius: size / 2 }]}
      >
        <Text style={[styles.clusterText, count >= 100 && styles.clusterTextSm]}>
          {count}
        </Text>
      </View>
    </Marker>
  );
});

const styles = StyleSheet.create({
  // Cụm pin khi zoom xa (kiểu Google Maps): bubble teal đếm số WC bên
  // trong, to dần theo độ đông để user ước lượng mật độ từ xa.
  cluster: {
    backgroundColor: colors.primaryDark,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  clusterText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 15,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.surface,
  },
  // Cụm >=100 điểm: chữ nhỏ lại để vừa bubble.
  clusterTextSm: { fontSize: 12 },
  // Kích thước cố định từng lớp để Android đo 1 lần, không nhấp nháy.
  dotPad: { padding: 12 },
  halo: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(25,184,176,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    // Nằm trong Marker: Android snapshot thành bitmap nên elevation gây
    // cắt/vỡ bóng — chỉ giữ shadow cho iOS, Android để 0.
    elevation: Platform.OS === "android" ? 0 : 5,
  },
  core: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  // Chấm bóng gloss góc trên-trái: hiệu ứng giọt nước 3D.
  gloss: {
    position: "absolute",
    top: 2,
    left: 2,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: outline.white90,
  },
});
