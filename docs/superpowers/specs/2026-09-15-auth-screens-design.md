# Auth Screens Design — Register + Forgot Password (mã 6 số qua email)

Ngày: 2026-09-15. Đã duyệt bởi user trước khi viết spec.

## Mục tiêu

- Màn `Register`: Email + Mật khẩu + Nhập lại mật khẩu, đấu API thật.
- Màn `ForgotPassword`: quên mật khẩu **thật**, luồng mã 6 số gửi qua email.
- Giữ đúng visual/UX của `LoginScreen` hiện có.

## Backend (`wc-finder-api`)

1. Migration `0007`: bảng `password_resets`
   (`id`, `user_id` FK users, `code_hash`, `expires_at`, `attempts`, `used_at`, `created_at`).
2. Mới `app/core/mailer.py`: gửi mail bằng `smtplib` + `email.message` chuẩn (không thêm dependency).
   Config mới trong settings: `SMTP_HOST`, `SMTP_PORT` (default 587 + STARTTLS), `SMTP_USER`,
   `SMTP_PASS`, `SMTP_FROM`. Chưa cấu hình → endpoint trả 503 "email chưa cấu hình".
3. Endpoints trong `app/api/routes/auth.py`:
   - `POST /auth/forgot` {email} → luôn trả 200 (chống dò email tồn tại); nếu user tồn tại:
     sinh mã 6 số, lưu hash pbkdf2 (tái dùng `app/core/passwords.py`), hết hạn 10 phút, gửi mail.
     Rate limit 5/phút.
   - `POST /auth/reset` {email, code, new_password} → kiểm tra: mã khớp hash, chưa hết hạn,
     `attempts < 5`, chưa dùng; sai thì tăng `attempts`; đúng thì hash mật khẩu mới
     (`hash_password`), đánh dấu `used_at`, trả 200.
4. Tests (`tests/`): forgot trả 200 cả khi email không tồn tại; reset thành công + login
   được bằng mật khẩu mới; sai mã → 401 và tăng attempts; mã hết hạn → 401; dùng lại mã → 401.

## App (`wc-finder-app`)

1. `src/services/auth.ts`: thêm `requestPasswordReset(email)`, `resetPassword(email, code, newPassword)`.
2. `src/screens/RegisterScreen.tsx` (mới, theo mẫu Login):
   fields Email / Mật khẩu / Nhập lại mật khẩu; validate client (format email, pass ≥ 6,
   nhập lại khớp); gọi `register()` (name tự lấy từ email); lỗi tiếng Việt qua `friendly()`
   (409 → "Email này đã được đăng ký"); thành công → `replace("Main")`;
   link "Đã có tài khoản? Đăng nhập" → về Login.
3. `src/screens/ForgotPasswordScreen.tsx` (mới, 1 màn 2 bước):
   - B1: nhập email → gọi `requestPasswordReset` → sang B2.
   - B2: nhập mã 6 số + mật khẩu mới + nhập lại (validate như Register) → gọi `resetPassword`
     → thành công → về Login kèm thông báo "Đổi mật khẩu thành công, hãy đăng nhập".
   - Nút "Gửi lại mã" với đếm ngược 60s; hiển thị lỗi 503 khi server chưa cấu hình mail.
4. Đấu dây: `navigation/types.ts` thêm route `Register`, `Forgot`;
   `navigation/index.tsx` đăng ký 2 màn; `LoginScreen`: "Quên mật khẩu?" → Forgot
   (bỏ alert sắp ra mắt), "Đăng ký" → Register (bỏ gọi register trực tiếp).

## Ngoài scope

- Đăng nhập mạng xã hội khác ngoài Google; đổi email; xác thực email lúc đăng ký.
- Magic link / deep link (đã loại so với mã 6 số vì tốn native config).

## Việc user cần làm sau implementation

- Cấp SMTP (khuyến nghị Gmail + app password) vào env backend (`SMTP_HOST/PORT/USER/PASS/FROM`)
  rồi restart container `api`; trước đó test luồng reset bằng API trực tiếp.
