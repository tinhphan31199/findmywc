import { api } from "./api";
import type { Province, Ward, WardDetail } from "../types";

function qs(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const addressApi = {
  provinces(search?: string): Promise<{ items: Province[]; total: number }> {
    return api.get<{ items: Province[]; total: number }>(
      `/provinces${qs({ search: search || undefined })}`,
    );
  },

  wards(
    provinceCode: number,
    search?: string,
    limit = 100,
  ): Promise<{ items: Ward[]; total: number }> {
    return api.get<{ items: Ward[]; total: number }>(
      `/provinces/${provinceCode}/wards${qs({ search: search || undefined, limit })}`,
    );
  },

  wardDetail(code: number): Promise<WardDetail> {
    return api.get<WardDetail>(`/wards/${code}`);
  },
};
