import { memo } from "react";
import { Image, StyleProp, ImageStyle } from "react-native";
import { ICON_ART, type ArtIconName } from "../assets/iconArtSource";

export const ArtIcon = memo(function ArtIcon({
  name,
  size = 28,
  style,
  onLoad,
}: {
  name: ArtIconName;
  size?: number;
  style?: StyleProp<ImageStyle>;
  // PointAnnotation trên Android chụp bitmap 1 lần lúc layout, trước khi
  // Image tải xong -> cần onLoad để gọi refresh() vẽ lại marker.
  onLoad?: () => void;
}) {
  return (
    <Image
      source={ICON_ART[name].source}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessible={false}
      onLoad={onLoad}
    />
  );
});
