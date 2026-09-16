import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Marker } from "react-native-maps";
import { colors, fonts } from "../../theme";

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
  return (
    <Marker coordinate={{ latitude, longitude }} anchor={{ x: 0.5, y: 0.5 }} onPress={onPress}>
      <View style={[styles.bubble, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={styles.text} numberOfLines={1}>
          {count > 99 ? "99+" : String(count)}
        </Text>
      </View>
    </Marker>
  );
});

const styles = StyleSheet.create({
  bubble: {
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#16345a",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  text: {
    color: "#ffffff",
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    fontSize: 13,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
