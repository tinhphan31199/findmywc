# WC Finder Admin

Giao diện quản trị WC Finder (Next.js 16 App Router, React 19, Tailwind CSS v4) với BFF giữ JWT trong cookie HttpOnly.

## Tính năng

- `/login`: đăng nhập quản trị, session cookie HttpOnly `wc_admin_at` / `wc_admin_rt`.
- `/dashboard`: chỉ số tổng quan, báo cáo đang mở, WC cập nhật gần đây.
- `/toilets`, `/toilets/new`, `/toilets/[id]`: danh sách/lọc/tìm, tạo/sửa WC với bản đồ Leaflet/OSM chọn toạ độ, đổi trạng thái kiểm duyệt, xoá có xác nhận, upload/ẩn/khôi phục ảnh, review kèm ảnh đính kèm và báo cáo liên quan.
- `/parkings`: danh sách/lọc/tìm bãi đỗ xe theo loại và trạng thái, tạo/sửa bãi đỗ xe với bản đồ Leaflet/OSM chọn toạ độ, xoá có xác nhận; thao tác ghi/xoá yêu cầu quyền `parkings.write`/`parkings.delete`.
- `/reports`: hàng đợi báo cáo và xử lý kèm ghi chú, tùy chọn cập nhật trạng thái/xác minh WC.
- `/reviews`: danh sách đánh giá kèm ảnh đính kèm, xoá kèm xác nhận.
- `/users`, `/users/[id]`: người dùng (chỉ đọc) và hoạt động gần đây.
- `/provinces`: quản lý tỉnh/phường hai khung, chặn xoá tỉnh còn phường.
- `/import-export` (menu "Dữ liệu & tìm kiếm"): export CSV theo bộ lọc; import CSV qua bước dry-run hiển thị lỗi và chỉ cho áp dụng khi dữ liệu hợp lệ; nút "Đồng bộ OpenSearch" (quyền `import.run`) đồng bộ toàn bộ WC kèm phường/xã, địa danh nổi tiếng vào chỉ mục tìm kiếm sau bước xác nhận và hiển thị số WC/lô đã đồng bộ.
- `/admins`: quản lý tài khoản quản trị (chỉ `SUPER_ADMIN`), tạo/sửa/đặt lại mật khẩu, tự bảo vệ tài khoản đang đăng nhập.
- `/audit`: nhật ký thao tác có bộ lọc, phân trang và metadata mở rộng.

Menu tài khoản cho phép đổi tên và mật khẩu. Giao diện ẩn/hiện hành động theo quyền của vai trò;
backend vẫn là nơi quyết định quyền cuối cùng. Không bao gồm push notification.

## Cấu hình

Sao chép `.env.local.example` thành `.env.local` (không commit) và điền:

- `ADMIN_API_URL`: địa chỉ backend .NET, mặc định `http://localhost:5080`.
- `WC_FINDER_API_URL`: địa chỉ FastAPI `wc-finder-api`, dùng cho proxy ảnh `/api/media/photos`.
- `ADMIN_COOKIE_SECURE`: `false` cho HTTP local, `true` khi chạy HTTPS/production.

Không đặt bí mật của backend vào biến `NEXT_PUBLIC_*`. Các biến trên chỉ đọc ở server (BFF).

## Chạy local

Cần backend .NET chạy trước (xem `../README.md`). Sau đó:

```bash
cd wc-finder-admin/wc-finder-admin-client
cp .env.local.example .env.local
npm install
npm run dev
```

Mở `http://localhost:3000`. Khi backend dùng DB local chung với FastAPI, cần DB/Redis đang chạy
(ví dụ `docker compose up -d db redis minio` trong `wc-finder-api`).

Các lệnh kiểm tra:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Kiến trúc BFF

- `src/app/api/auth/*`: đăng nhập, làm mới phiên, đăng xuất; token được ghi vào cookie HttpOnly `wc_admin_at` / `wc_admin_rt`, không trả token về trình duyệt.
- `src/app/api/admin/[...path]`: kiểm tra Origin với request ghi, gắn Bearer token, tự làm mới khi token sắp hết hạn (30 giây) hoặc upstream trả 401, thử lại một lần với body đã buffer, single-flight refresh theo refresh token.
- `src/app/api/media/photos`: chỉ chấp nhận key dạng `toilets/<uuid>.(jpg|jpeg|png|webp)` và `size=thumb|full`, chuyển tiếp tới FastAPI `/api/v1/photos/view`.
- Logic dùng chung nằm ở `src/lib` và có unit test bằng Vitest trong `tests/`.
