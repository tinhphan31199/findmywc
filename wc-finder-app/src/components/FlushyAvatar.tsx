import { memo } from "react";
import {
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { colors } from "../theme";
import { avatarById, frameById, type AvatarId, type FrameId } from "../utils/avatar";

// Avatar Flushy dạng tròn, có thể phủ khung đã mở khóa lên trên.
// `size` là đường kính phần avatar; khung vẽ rộng gấp 1.5 lần để ôm trọn.
export const FlushyAvatar = memo(function FlushyAvatar({
  avatarId,
  frameId,
  size = 88,
  style,
}: {
  avatarId: AvatarId;
  frameId?: FrameId | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const avatar = avatarById(avatarId);
  const frame = frameId ? frameById(frameId) : null;
  const frameSize = Math.round(size * 1.5);
  const ring = Math.max(2, Math.round(size * 0.045));
  const rimSize = size + ring * 2;

  return (
    <View
      style={[styles.root, { width: frameSize, height: frameSize }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        style={[
          styles.rim,
          {
            width: rimSize,
            height: rimSize,
            borderRadius: rimSize / 2,
          },
        ]}
      >
        <View
          style={[
            styles.disc,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: avatar.tint,
            },
          ]}
        >
          <Image
            source={avatar.art.source}
            style={{ width: size, height: size }}
            resizeMode="contain"
            accessible={false}
          />
        </View>
      </View>
      {frame ? (
        <Image
          source={frame.art.source}
          style={[
            styles.frame,
            { width: frameSize, height: frameSize },
          ]}
          resizeMode="contain"
          accessible={false}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    alignItems: "center",
    justifyContent: "center",
  },
  rim: {
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  disc: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  frame: {
    position: "absolute",
    top: 0,
    left: 0,
  },
});
