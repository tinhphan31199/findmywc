import * as FileSystem from "expo-file-system";

// KHÔNG import tĩnh "expo-image-manipulator" ở top-level: nếu native
// module chưa link (pods cũ, Expo Go lệch SDK) thì Metro crash ngay lúc
// khởi động app. Import động trong try/catch để lỗi rơi về ảnh gốc.
type Manipulator = typeof import("expo-image-manipulator");

async function loadManipulator(): Promise<Manipulator | null> {
  try {
    return await import("expo-image-manipulator");
  } catch {
    return null;
  }
}

// Cạnh dài nhất sau khi resize. 1280px đủ nét cho ảnh toilet xem trên
// điện thoại, đồng thời kéo file từ 3-8MB (ảnh camera gốc) xuống ~200-500KB.
const MAX_EDGE = 1280;
// Chất lượng JPEG sau nén. 0.7 là điểm cân bằng nét / dung lượng.
const QUALITY = 0.7;
// BE từ chối ảnh > 5MB (413/422) — chặn sớm ở client cho báo lỗi rõ ràng.
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface CompressedImage {
  uri: string;
  mimeType: string;
  width: number;
  height: number;
}

/** Kích thước file (bytes), null nếu không đọc được. */
export async function fileSizeAsync(uri: string): Promise<number | null> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && typeof info.size === "number" ? info.size : null;
  } catch {
    return null;
  }
}

/**
 * Nén + resize ảnh về JPEG trước khi gửi lên máy chủ.
 * - Resize giữ tỉ lệ, cạnh dài nhất = MAX_EDGE (ảnh nhỏ hơn giữ nguyên).
 * - Convert mọi định dạng (kể cả HEIC của iPhone) sang JPEG nên luôn
 *   qua được kiểm tra JPG/PNG/WEBP của BE.
 * - Lỗi nén (thiếu native module, file lạ...) thì trả về ảnh gốc kèm
 *   đúng mime gốc (không gắn nhãn JPEG oan) để luồng chụp/gửi không kẹt
 *   và bước kiểm tra định dạng/size phía sau vẫn đúng.
 */
export async function compressImageAsync(
  uri: string,
  width?: number | null,
  height?: number | null,
  opts?: { maxEdge?: number; compress?: number; sourceMimeType?: string | null },
): Promise<CompressedImage> {
  const maxEdge = opts?.maxEdge ?? MAX_EDGE;
  const compress = opts?.compress ?? QUALITY;
  const fallback: CompressedImage = {
    uri,
    mimeType: opts?.sourceMimeType || "image/jpeg",
    width: width ?? 0,
    height: height ?? 0,
  };
  try {
    const lib = await loadManipulator();
    if (!lib) return fallback;
    const actions =
      width && height && Math.max(width, height) > maxEdge
        ? [
            width >= height
              ? { resize: { width: maxEdge } }
              : { resize: { height: maxEdge } },
          ]
        : [];
    const out = await lib.manipulateAsync(uri, actions, {
      compress,
      format: lib.SaveFormat.JPEG,
    });
    return {
      uri: out.uri,
      mimeType: "image/jpeg",
      width: out.width,
      height: out.height,
    };
  } catch {
    return fallback;
  }
}
