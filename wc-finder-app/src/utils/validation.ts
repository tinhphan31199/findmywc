/**
 * Regex + validate + sanitize tập trung cho mọi ô input.
 * Quy ước: hàm validate trả về `string | null` (null = hợp lệ),
 * message tiếng Việt để màn hình hiển thị trực tiếp.
 */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const OTP_RE = /^\d{6}$/;

// Giới hạn khớp BE (schemas/ + Query max_length).
export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MAX = 60;
export const SEARCH_MAX = 100;
export const ADDRESS_SEARCH_MAX = 300;
export const OTP_MAX = 6;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

/** Chỉ giữ chữ số, cắt đúng độ dài — dùng cho ô mã OTP 6 số. */
export function sanitizeDigits(v: string, max = OTP_MAX): string {
  return v.replace(/[^0-9]/g, "").slice(0, max);
}

/**
 * Làm sạch text tự do: bỏ ký tự điều khiển, gộp khoảng trắng,
 * trim 2 đầu, cắt đúng max. Dùng trước khi gửi tên/địa chỉ/bình luận.
 */
export function sanitizeText(v: string, max: number): string {
  return v
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function validateEmail(v: string): string | null {
  const mail = v.trim();
  if (!mail) return "Vui lòng nhập email.";
  if (mail.length > EMAIL_MAX || !EMAIL_RE.test(mail)) {
    return "Email chưa đúng định dạng.";
  }
  return null;
}

export function validatePassword(v: string): string | null {
  if (!v) return "Vui lòng nhập mật khẩu.";
  if (v.length < PASSWORD_MIN) {
    return `Mật khẩu phải từ ${PASSWORD_MIN} ký tự trở lên.`;
  }
  if (v.length > PASSWORD_MAX) {
    return `Mật khẩu tối đa ${PASSWORD_MAX} ký tự.`;
  }
  return null;
}

export function validatePasswordConfirm(
  password: string,
  confirm: string,
): string | null {
  if (password !== confirm) return "Mật khẩu nhập lại chưa khớp.";
  return null;
}

export function validateOtp(v: string): string | null {
  if (!OTP_RE.test(v.trim())) return "Mã xác nhận gồm 6 số.";
  return null;
}

export function validateDisplayName(v: string): string | null {
  const name = sanitizeText(v, DISPLAY_NAME_MAX);
  if (!name) return "Vui lòng nhập tên hiển thị.";
  return null;
}

/** Ô tìm WC theo địa chỉ (BE AiScanRequest: 2–300 ký tự). */
export function validateAddressQuery(v: string): string | null {
  const q = v.trim();
  if (!q) return "Vui lòng nhập địa chỉ.";
  if (q.length < 2) return "Địa chỉ quá ngắn, nhập chi tiết hơn.";
  return null;
}
