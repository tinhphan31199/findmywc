import { Image, type ImageProps } from "expo-image";

/**
 * Ảnh cache đĩa + memory (expo-image), thay RN <Image> cho ảnh toilet.
 * - Ảnh remote (S3/BE proxy) chỉ tải 1 lần, lần sau đọc từ disk.
 * - transition 200ms thay fadeDuration, contentFit="cover" thay resizeMode.
 */
export function CachedImage(props: ImageProps) {
  return (
    <Image
      cachePolicy="memory-disk"
      contentFit="cover"
      transition={200}
      recyclingKey={typeof props.source === "object" && props.source !== null && "uri" in props.source ? (props.source as { uri?: string }).uri : undefined}
      {...props}
    />
  );
}
