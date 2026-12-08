import { memo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Marker } from "react-native-maps";
import { ToiletMarker } from "../ToiletMarker";
import { useMapStore } from "../../stores/mapStore";
import { colors, outline } from "../../theme";
import { formatDistance, openLabel } from "../../utils/format";
import type { NearbyToilet } from "../../types";

// Android snapshot nội dung Marker thành bitmap. Trên một số máy,
// bitmap frozen (tracksViewChanges=false) bị corrupt -> marker méo/khuyết
// dù snapshot đúng lúc. Chiến lược hiện tại: live vĩnh viễn
// (tracksViewChanges) + mount khi mapReady calm để snapshot đầu sạch.
// Nếu máy yếu lag vì re-snapshot, tối ưu sau bằng remount-key.

// Chấm GPS: live vĩnh viễn (xem chú thích trên, không freeze).
export const UserDot = memo(function UserDot({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      // TEST bisect: live vĩnh viễn (không freeze). Nếu hết bể -> bitmap
      // frozen bị corrupt trên máy này, giữ live luôn (đánh đổi perf).
      tracksViewChanges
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
  onSelect,
}: {
  toilet: NearbyToilet;
  selected: boolean;
  focused: boolean;
  onSelect: (t: NearbyToilet) => void;
}) {
  return (
    <Marker
      coordinate={{ latitude: t.latitude, longitude: t.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      // TEST bisect: live vĩnh viễn, bỏ freeze (xem UserDot test).
      tracksViewChanges
      // Tên + mô tả cho TalkBack và callout native khi chạm pin.
      title={t.name ?? "Nhà vệ sinh công cộng"}
      description={`${openLabel(t.open_now)} · ${formatDistance(t.distance_meters)}`}
      // Pin đang chọn/focus nổi lên trên cụm pin thường.
      zIndex={selected || focused ? 200 : 2}
      onPress={() => onSelect(t)}
      onDeselect={() => useMapStore.getState().select(null)}
    >
      <ToiletMarker toilet={t} selected={selected} focused={focused} />
    </Marker>
  );
});

const styles = StyleSheet.create({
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
