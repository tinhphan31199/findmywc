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
};
