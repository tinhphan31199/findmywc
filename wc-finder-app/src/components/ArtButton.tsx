import { memo } from "react";
import {
  Image,
  StyleSheet,
  TouchableOpacity,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { BUTTON_ART, type ButtonArtName } from "../assets/buttonArtSource";

// Nút ảnh 3D đúc sẵn (pill bóng + chip icon + chữ tiếng Việt nằm luôn trong
// ảnh). `fluid` cho ảnh giãn theo bề ngang container (nút full-width form/
// sheet); mặc định giữ đúng kích thước dp gốc của ảnh. accessibilityLabel
// bắt buộc truyền vì chữ đã nằm trong ảnh, TalkBack/VoiceOver không đọc được.
export const ArtButton = memo(function ArtButton({
  art,
  onPress,
  disabled = false,
  accessibilityLabel,
  style,
  fluid = false,
}: {
  art: ButtonArtName;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
  fluid?: boolean;
}) {
  const a = BUTTON_ART[art];
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityState={disabled ? { disabled: true } : undefined}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.btn,
        fluid
          ? { width: "100%", aspectRatio: a.width / a.height }
          : { width: a.width, height: a.height },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Image
        source={a.source}
        style={styles.img}
        resizeMode="contain"
        accessible={false}
      />
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  btn: { alignSelf: "center" },
  img: { width: "100%", height: "100%" },
  disabled: { opacity: 0.6 },
});
