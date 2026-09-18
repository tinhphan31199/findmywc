import { memo, useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Marker } from "react-native-maps";
import { ToiletMarker } from "../ToiletMarker";
import { useMapStore } from "../../stores/mapStore";
import { colors } from "../../theme";
import type { NearbyToilet } from "../../types";

// Android snapshot nội dung Marker thành bitmap 1 lần. Nếu đóng băng
// (tracksViewChanges={false}) trước khi native đo xong — text/badge chưa
// có kích thước, chi tiết absolute chưa chốt — bitmap đông cứng ở trạng
// thái "khuyết", bản release dính nhiều hơn dev.
// -> live-then-freeze theo onLayout: native báo đo xong mới bắt đầu đếm
// 400ms cho text settle rồi freeze (fallback 2500ms nếu onLayout không
// bao giờ nổ). Pin đang chọn/focus luôn giữ live để đổi kích thước/màu sắc.
export function useSettled(): { settled: boolean; onLayout: () => void } {
  const [laidOut, setLaidOut] = useState(false);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), laidOut ? 400 : 2500);
    return () => clearTimeout(t);
  }, [laidOut]);
  return { settled, onLayout: () => setLaidOut(true) };
}

// Chấm GPS: live lúc mount rồi đóng băng để đứng yên tuyệt đối,
// không nhấp nháy khi state khác (select marker, mở sheet...) re-render.
export const UserDot = memo(function UserDot({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  const { settled, onLayout } = useSettled();
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={!settled}
      // Chấm GPS luôn nổi trên pin toilet (không là bị che "khuyết").
      zIndex={100}
    >
      {/* Kawaii GPS: halo aqua + nhân teal bóng gloss như giọt nước. */}
      <View style={styles.halo} onLayout={onLayout}>
        <View style={styles.ring}>
          <View style={styles.core}>
            <View style={styles.gloss} />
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
  const { settled, onLayout } = useSettled();
  return (
    <Marker
      coordinate={{ latitude: t.latitude, longitude: t.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      // Đóng băng view native khi layout đã ổn định và pin không ở trạng
      // thái live (chọn/focus giữ live để đổi màu). Freeze ngay từ đầu
      // là nguyên nhân marker bể trên bản release.
      tracksViewChanges={selected || focused || !settled}
      // Pin đang chọn/focus nổi lên trên cụm pin thường.
      zIndex={selected || focused ? 200 : 2}
      onPress={() => onSelect(t)}
      onDeselect={() => useMapStore.getState().select(null)}
    >
      <ToiletMarker
        toilet={t}
        selected={selected}
        focused={focused}
        onLayout={onLayout}
      />
    </Marker>
  );
});

const styles = StyleSheet.create({
  // Kích thước cố định từng lớp để Android đo 1 lần, không nhấp nháy.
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
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    // shadowColor: "#087F83",
    // shadowOpacity: 0.3,
    // shadowRadius: 8,
    // shadowOffset: { width: 0, height: 3 },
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
    borderColor: "#FFFFFF",
  },
  // Chấm bóng gloss góc trên-trái: hiệu ứng giọt nước 3D.
  gloss: {
    position: "absolute",
    top: 2,
    left: 2,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.9)",
  },
});
