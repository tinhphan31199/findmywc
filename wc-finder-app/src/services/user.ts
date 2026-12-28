import { api } from "./api";
import { ensureToken } from "./session";
import type { NearbyToilet } from "../types";

export interface GamificationLevel {
  code: string;
  name: string;
  min_points: number;
  icon: string;
  description: string;
}

export interface GamificationBadge {
  code: string;
  name: string;
  description: string;
  icon: string;
  earned: boolean;
  current: number;
  target: number;
  progress: number;
}

export interface PointsRule {
  action: string;
  label: string;
  points: number;
}

export interface GamificationSummary {
  points: number;
  toilets_added: number;
  verifications: number;
  contributions: number;
  level: GamificationLevel;
  next_level: GamificationLevel | null;
  points_to_next: number;
  progress: number;
  badges: GamificationBadge[];
  points_rules: PointsRule[];
}

export interface LeaderboardProvince {
  code: number;
  name: string;
  points: number;
  contributions: number;
}

export interface LeaderboardItem {
  rank: number;
  display_name: string;
  is_me: boolean;
  points: number;
  level: GamificationLevel;
  toilets_added: number;
  verifications: number;
  contributions: number;
}

export interface LeaderboardResponse {
  scope?: "province" | "national";
  province: { code: number; name: string } | null;
  provinces: LeaderboardProvince[];
  items: LeaderboardItem[];
  total: number;
  total_points?: number;
  limit: number;
  my_ranking: LeaderboardItem | null;
  points_rules: PointsRule[];
}

export interface UserStats {
  reviews: number;
  photos: number;
  toilets: number;
  contributions: number;
  gamification?: GamificationSummary;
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
  leaderboard(provinceCode?: number, limit = 50): Promise<LeaderboardResponse> {
    const qs = new URLSearchParams();
    if (provinceCode != null) {
      qs.set("scope", "province");
      qs.set("province_code", String(provinceCode));
    } else {
      qs.set("scope", "national");
    }
    qs.set("limit", String(limit));
    return api.get<LeaderboardResponse>(
      `/gamification/leaderboard?${qs.toString()}`,
      true,
    );
  },
  // Xoá tài khoản trên máy chủ (đánh giá/ảnh/báo cáo đi kèm). Máy chủ cũ
  // chưa có endpoint -> 405/404, caller hiện thông báo phù hợp.
  async deleteAccount(): Promise<void> {
    await ensureToken();
    await api.delete<{ ok: boolean }>("/users/me", true);
  },
  favorites(
    lat?: number,
    lng?: number,
  ): Promise<{ items: NearbyToilet[]; total: number }> {
    const qs = new URLSearchParams();
    if (lat != null && lng != null) {
      qs.set("lat", String(lat));
      qs.set("lng", String(lng));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return api.get<{ items: NearbyToilet[]; total: number }>(
      `/users/me/favorites${suffix}`,
      true,
    );
  },
  setFavorite(toiletId: string): Promise<{ ok: boolean; favorited: boolean }> {
    return api.put<{ ok: boolean; favorited: boolean }>(
      `/users/me/favorites/${encodeURIComponent(toiletId)}`,
      {},
      true,
    );
  },
  removeFavorite(
    toiletId: string,
  ): Promise<{ ok: boolean; favorited: boolean }> {
    return api.delete<{ ok: boolean; favorited: boolean }>(
      `/users/me/favorites/${encodeURIComponent(toiletId)}`,
      true,
    );
  },
};
