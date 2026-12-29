import { api } from "./api";
import { parseOverviewStats, type OverviewStats } from "../utils/cityOverview";

export const overviewStatsQueryKey = ["stats", "overview"] as const;

export const statsApi = {
  async overview(): Promise<OverviewStats> {
    const raw = await api.get<unknown>("/stats/overview", false);
    const parsed = parseOverviewStats(raw);
    if (!parsed) {
      throw new Error("Dữ liệu tổng quan không hợp lệ");
    }
    return parsed;
  },
};
