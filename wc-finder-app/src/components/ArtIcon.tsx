import { Image, StyleProp, ImageStyle } from "react-native";
import { ICON_ART, type ArtIconName } from "../assets/iconArtSource";

// Icon 3D kawaii nhung base64. Chi truyen uri (khong kem width/height)
// de RN Image khong ep kich thuoc theo px cua source.
export function ArtIcon({
  name,
  size = 28,
  style,
  onLoad,
}: {
  name: ArtIconName;
  size?: number;
  style?: StyleProp<ImageStyle>;
  // PointAnnotation trên Android chụp bitmap 1 lần lúc layout, trước khi
  // Image base64 decode xong -> cần onLoad để gọi refresh() vẽ lại marker.
  onLoad?: () => void;
}) {
  return (
    <Image
      source={{ uri: ICON_ART[name].uri }}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessible={false}
      onLoad={onLoad}
    />
  );
}
