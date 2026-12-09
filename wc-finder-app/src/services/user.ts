import { api } from "./api";
import { ensureToken } from "./session";

export interface UserStats {
  reviews: number;
  photos: number;
  toilets: number;
  contributions: number;
}

export interface UserProfile {
  id: string;
  email: string | null;
  name: string | null;
}

export const userApi = {
  async stats(): Promise<UserStats> {
    await ensureToken();
    return api.get<UserStats>("/users/me/stats", true);
  },
  // Tên + email resolve từ token. Không gọi ensureToken: chưa có token
  // thì caller tự coi như khách (để trống), tránh tạo token ẩn danh vô ích.
  me(): Promise<UserProfile> {
    return api.get<UserProfile>("/users/me", true);
  },
  updateName(name: string): Promise<UserProfile> {
    return api.patch<UserProfile>("/users/me", { name }, true);
  },
  // Xoá tài khoản trên máy chủ (đánh giá/ảnh/báo cáo đi kèm). Máy chủ cũ
  // chưa có endpoint -> 405/404, caller hiện thông báo phù hợp.
  async deleteAccount(): Promise<void> {
    await ensureToken();
    await api.delete<{ ok: boolean }>("/users/me", true);
  },
};
