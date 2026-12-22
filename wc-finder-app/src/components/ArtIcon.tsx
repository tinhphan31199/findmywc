import { Image, StyleProp, ImageStyle } from "react-native";
import { ICON_ART, type ArtIconName } from "../assets/iconArtSource";

// Icon 3D kawaii nhung base64. Chi truyen uri (khong kem width/height)
// de RN Image khong ep kich thuoc theo px cua source.
export function ArtIcon({
  name,
  size = 28,
  style,
}: {
  name: ArtIconName;
  size?: number;
  style?: StyleProp<ImageStyle>;
}) {
  return (
    <Image
      source={{ uri: ICON_ART[name].uri }}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessible={false}
    />
  );
}
