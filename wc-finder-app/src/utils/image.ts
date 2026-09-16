/**
 * Specbuild §7: thumbnail list (160x100, 120x80) không tải ảnh gốc.
 * URL proxy BE `/photos/view?key=...` hỗ trợ `&size=thumb` (400px JPEG).
 * URL ngoài (ảnh AI, file local) giữ nguyên.
 */
export function thumbUrl(url: string): string {
  if (url.includes("/photos/view?")) {
    return url.includes("size=") ? url : `${url}&size=thumb`;
  }
  return url;
}
