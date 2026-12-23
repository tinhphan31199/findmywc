import { memo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { PointAnnotation } from "@maplibre/maplibre-react-native";
import { ToiletMarker } from "../ToiletMarker";
import { colors, fonts, outline } from "../../theme";
import type { NearbyToilet } from "../../types";

// PointAnnotation trên Android raster child view thành bitmap lúc mount/layout.
// Đổi trạng thái hiển thị (selected/focused/tipped/scale/label/màu) -> HomeScreen
// đổi key + annotationId để remount annotation -> bitmap mới (không có cơ
// chế tracksViewChanges như react-native-maps cũ).
// Không truyền onDeselected: Android chỉ bắn onDeselected khi chạm lại marker
// đang active (không bắn onSelected), nên HomeScreen remount pin vừa chạm bằng
// epoch trong key/id để lần chạm sau luôn vào onSelected.

// Chấm GPS: hình không đổi, chỉ cập nhật coordinate native.
export const UserDot = memo(function UserDot({
  id = "home-user-dot",
  latitude,
  longitude,
}: {
  id?: string;
  latitude: number;
  longitude: number;
}) {
  return (
    <PointAnnotation id={id} coordinate={[longitude, latitude]}>
      {/* Padding trong suốt: bitmap đo hụt thì ăn pixel trong suốt,
          không khuyết chấm GPS (đối xứng nên anchor vẫn trúng tâm). */}
      <View style={styles.dotPad} collapsable={false}>
        <View style={styles.halo}>
          <View style={styles.ring}>
            <View style={styles.core}>
              <View style={styles.gloss} />
            </View>
          </View>
        </View>
      </View>
    </PointAnnotation>
  );
});

// Pin toilet: memo theo (toilet, selected, focused, scale, tipped, annotationId)
// nên bấm marker này chỉ vẽ lại đúng pin đó.
export const ToiletPin = memo(function ToiletPin({
  annotationId,
  toilet: t,
  selected,
  focused,
  scale,
  tipped = false,
  onSelect,
}: {
  annotationId: string;
  toilet: NearbyToilet;
  selected: boolean;
  focused: boolean;
  scale: number;
  tipped?: boolean;
  onSelect: (t: NearbyToilet) => void;
}) {
  return (
    <PointAnnotation
      id={annotationId}
      coordinate={[t.longitude, t.latitude]}
      onSelected={() => onSelect(t)}
    >
      <ToiletMarker
        toilet={t}
        selected={selected}
        focused={focused}
        scale={scale}
        tipped={tipped}
      />
    </PointAnnotation>
  );
});

// Cụm marker zoom xa: 1 bubble đếm số WC gần nhau (do HomeScreen gom
// theo lưới toạ độ). Bấm bubble -> HomeScreen zoom tới tâm cụm.
export const ClusterPin = memo(function ClusterPin({
  annotationId,
  latitude,
  longitude,
  count,
  onPress,
}: {
  annotationId: string;
  latitude: number;
  longitude: number;
  count: number;
  onPress: () => void;
}) {
  const size = count >= 100 ? 60 : count >= 10 ? 52 : 44;
  return (
    <PointAnnotation
      id={annotationId}
      coordinate={[longitude, latitude]}
      onSelected={onPress}
    >
      <View
        accessibilityLabel={`Cụm ${count} nhà vệ sinh`}
        style={[styles.cluster, { width: size, height: size, borderRadius: size / 2 }]}
        collapsable={false}
      >
        <Text style={[styles.clusterText, count >= 100 && styles.clusterTextSm]}>
          {count}
        </Text>
      </View>
    </PointAnnotation>
  );
});

const styles = StyleSheet.create({
  // Cụm pin khi zoom xa: bubble teal đếm số WC bên trong, to dần theo
  // độ đông để user ước lượng mật độ từ xa.
  cluster: {
    backgroundColor: colors.primaryDark,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    // Bitmap annotation trên Android sẽ vỡ bóng nếu elevation > 0.
    elevation: 0,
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
    // Bitmap annotation: bỏ elevation trên Android để không cắt/vỡ bóng.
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
