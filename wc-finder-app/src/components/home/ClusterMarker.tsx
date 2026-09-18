import { memo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Marker } from "react-native-maps";
import { colors, fonts } from "../../theme";
import { ToiletGlyph } from "../icons";
import { useSettled } from "./HomePins";

function sizeFor(count: number): number {
  if (count >= 50) return 56;
  if (count >= 20) return 50;
  if (count >= 10) return 44;
  return 38;
}

export const ClusterMarker = memo(function ClusterMarker({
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
  const size = sizeFor(count);
  const r = 18;
  // Live lúc mount để Android snapshot đúng sau khi text đếm đo xong
  // (onLayout), rồi đóng băng để cụm đông không re-snapshot mỗi render.
  const { settled, onLayout } = useSettled();
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={!settled}
      zIndex={1}
      onPress={onPress}
    >
      {/* Toy blocks xếp chồng: khối aqua sau + khối trắng trước + số navy. */}
      <View
        style={[styles.stack, { width: size + 6, height: size + 6 }]}
        onLayout={onLayout}
      >
        <View style={[styles.back, { width: size, height: size, borderRadius: r }]} />
        <View style={[styles.front, { width: size, height: size, borderRadius: r }]}>
          <ToiletGlyph size={16} />
          <Text style={styles.text} numberOfLines={1}>
            {count > 99 ? "99+" : String(count)}
          </Text>
        </View>
      </View>
    </Marker>
  );
});

const styles = StyleSheet.create({
  // Container đo cố định size+6 để khối sau (offset 6px) không bị cắt
  // trên Android. Không dùng rotate/scale (tràn bounds là cắt ngay).
  stack: {},
  back: {
    position: "absolute",
    left: 6,
    top: 6,
    backgroundColor: "#BFEDEA",
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  front: {
    position: "absolute",
    left: 0,
    top: 0,
    backgroundColor: "#FFFFFF",
    borderWidth: 3,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    // shadowColor: "#087F83",
    // shadowOpacity: 0.22,
    // shadowRadius: 10,
    // shadowOffset: { width: 0, height: 4 },
    // Trong Marker: bỏ elevation trên Android để khỏi cắt bitmap snapshot.
    elevation: Platform.OS === "android" ? 0 : 5,
  },
  text: {
    color: colors.primaryDark,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
