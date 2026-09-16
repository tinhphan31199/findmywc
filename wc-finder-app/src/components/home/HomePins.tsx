import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { Marker } from "react-native-maps";
import { ToiletMarker } from "../ToiletMarker";
import { useMapStore } from "../../stores/mapStore";
import { colors } from "../../theme";
import type { NearbyToilet } from "../../types";

// Chấm GPS: memo + tracksViewChanges={false} để đứng yên tuyệt đối,
// không nhấp nháy khi state khác (select marker, mở sheet...) re-render.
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
      tracksViewChanges={false}
    >
      <View style={styles.you} />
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
      // Đóng băng view native khi không chọn để khỏi vẽ lại/chớp
      // mỗi lần Home render; pin đang chọn/focus giữ live để đổi màu.
      tracksViewChanges={selected || focused}
      onPress={() => onSelect(t)}
      onDeselect={() => useMapStore.getState().select(null)}
    >
      <ToiletMarker toilet={t} selected={selected} focused={focused} />
    </Marker>
  );
});

const styles = StyleSheet.create({
  you: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: "#ffffff",
  },
});
