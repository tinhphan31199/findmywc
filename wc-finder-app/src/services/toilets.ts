import {
  api,
  getToken,
  refreshAccessToken,
  ApiError,
  API_BASE,
  ASSET_BASE,
} from "./api";
import { ensureToken } from "./session";
import type {
  AiScanAccepted,
  AiScanJob,
  AiScanResponse,
  NearbyFilters,
  NearbyResponse,
  NearbyToilet,
  PhotoItem,
  ReportType,
  ReviewInput,
  ReviewItem,
  ToiletDetail,
} from "../types";

function query(params: Record<string, string | number | boolean | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) sp.set(k, String(v));
  }
  return sp.toString();
}

export const toiletApi = {
  nearby(
    lat: number,
    lng: number,
    f: NearbyFilters,
    limit = 20,
    offset = 0,
    q?: string,
  ): Promise<NearbyResponse> {
    // BE/DB lưu enum chữ hoa (OSM import cũ có thể còn chữ thường) —
    // chuẩn hoá để bộ lọc đã lưu từ bản cũ vẫn khớp.
    const gender = f.gender?.trim().toUpperCase() || undefined;
    const toiletType = f.toilet_type?.trim().toUpperCase() || undefined;
    return api.get<NearbyResponse>(
      `/toilets/nearby?${query({
        lat,
        lng,
        radius: f.radius,
        limit,
        offset,
        free_only: f.free_only,
        wheelchair: f.wheelchair,
        gender,
        open_now: f.open_now,
        toilet_type: toiletType,
        sort: f.sort,
        q,
      })}`,
    );
  },

  detail(id: string, lat?: number, lng?: number): Promise<ToiletDetail> {
    const qs = new URLSearchParams();
    if (lat !== undefined && lng !== undefined) {
      qs.set("lat", String(lat));
      qs.set("lng", String(lng));
    }
    // Domain ảnh do FE truyền để BE ghép với key trong DB.
    if (ASSET_BASE) qs.set("asset_base", ASSET_BASE);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return api.get<ToiletDetail>(`/toilets/${id}${suffix}`);
  },

  duplicates(lat: number, lng: number) {
    return api.get<NearbyResponse>(
      `/toilets/duplicates?${query({ lat, lng })}`,
    );
  },

  /** Tạo mô tả Tổng quan bằng Gemini cho toilet chưa có content (có rồi BE trả cached). */
  describe(id: string) {
    return api.post<{ id: string; content: string; cached: boolean }>(
      `/toilets/${id}/describe`,
      {},
      true,
    );
  },

  /** Quét AI bất đồng bộ: POST nhận job ngay (202), rồi poll job mỗi 2s. */
  async aiScan(location: string, latitude?: number, longitude?: number, limit = 10) {
    await ensureToken().catch(() => null);
    return api.post<AiScanAccepted>(
      "/toilets/ai-scan",
      { location, latitude, longitude, limit },
      true,
    );
  },

  async aiScanJob(jobId: string) {
    await ensureToken().catch(() => null);
    return api.get<AiScanJob>(
      `/toilets/ai-scan/jobs/${encodeURIComponent(jobId)}`,
      true,
    );
  },

  /** Start job + poll mỗi 2s tới khi done/failed. onTick gọi mỗi lần poll
   * để FE hiển thị "đang tìm kiếm trong khu vực này…". */
  async aiScanAndWait(
    location: string,
    latitude?: number,
    longitude?: number,
    limit = 10,
    opts?: {
      intervalMs?: number;
      timeoutMs?: number;
      onTick?: (elapsedMs: number) => void;
      cancelled?: () => boolean;
    },
  ): Promise<AiScanJob> {
    const intervalMs = opts?.intervalMs ?? 2000;
    const timeoutMs = opts?.timeoutMs ?? 180000;
    const started = await this.aiScan(location, latitude, longitude, limit);
    const t0 = Date.now();
    for (;;) {
      if (opts?.cancelled?.()) throw new Error("cancelled");
      await new Promise((r) => setTimeout(r, intervalMs));
      if (opts?.cancelled?.()) throw new Error("cancelled");
      const job = await this.aiScanJob(started.job_id);
      opts?.onTick?.(Date.now() - t0);
      if (job.status === "done" || job.status === "failed") return job;
      if (Date.now() - t0 > timeoutMs) throw new Error("timeout");
    }
  },

  create(payload: {
    name?: string;
    latitude: number;
    longitude: number;
    address?: string;
    type?: string;
    gender?: string;
    content?: string;
    source?: string;
    is_free?: boolean;
    features?: Record<string, boolean>;
    // Khung giờ "HH:MM-HH:MM" (vd "07:00-22:00") hoặc "24/7"; BE parse được
    // cả range qua đêm để tính open_now.
    opening_hours?: string;
    is_open_24h?: boolean;
  }) {
    return api.post<{ id: string; verification_status: string }>(
      "/toilets",
      payload,
      true,
    );
  },

  addReview(id: string, input: ReviewInput) {
    return api.post<{
      id: string;
      rating: number | null;
      review_count: number;
      verification_status: string;
    }>(`/toilets/${id}/reviews`, input, true);
  },

  listReviews(id: string, opts?: { limit?: number; offset?: number }) {
    return api.get<{ items: ReviewItem[]; total: number }>(
      `/toilets/${id}/reviews?${query({
        limit: opts?.limit ?? 20,
        offset: opts?.offset,
        asset_base: ASSET_BASE,
      })}`,
    );
  },

  addReport(id: string, type: ReportType, comment?: string) {
    return api.post<{ id: string; verification_status: string }>(
      `/toilets/${id}/reports`,
      { type, comment },
      true,
    );
  },

  photos(id: string) {
    return api.get<{ items: PhotoItem[]; total: number }>(
      `/toilets/${id}/photos?${query({ asset_base: ASSET_BASE })}`,
    );
  },

  async presign(contentType: string) {
    return api.post<{
      upload_url: string;
      fields: Record<string, string>;
      file_url: string;
      expires_in: number;
    }>("/uploads/presign", { content_type: contentType }, true);
  },

  async uploadPhoto(
    toiletId: string,
    localUri: string,
    contentType: string,
    reviewId?: string | null,
  ): Promise<void> {
    // Upload qua BE (proxy S3): app chỉ cần gọi được API, không cần
    // gọi thẳng MinIO. BE trả về {id, url} sau khi lưu record.
    const doUpload = async (token: string | null) => {
      const form = new FormData();
      form.append("file", {
        uri: localUri,
        type: contentType,
        name: `photo.${contentType.split("/")[1]}`,
      } as unknown as Blob);
      if (reviewId) form.append("review_id", reviewId);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 60000);
      try {
        return await fetch(`${API_BASE}/toilets/${toiletId}/photos/upload`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
    };
    let res = await doUpload(await getToken());
    // Access hết hạn giữa chừng -> refresh 1 lần (single-flight dùng chung
    // với api.ts) rồi thử lại, giữ upload.
    if (res.status === 401) {
      const refreshed = await refreshAccessToken();
      if (refreshed) res = await doUpload(refreshed);
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new ApiError(res.status, body);
    }
  },

  /** Luồng cũ: presigned-POST trực tiếp lên S3 (giữ lại dự phòng). */
  async uploadPhotoDirect(
    toiletId: string,
    localUri: string,
    contentType: string,
  ): Promise<void> {
    // S3 presigned POST uses multipart form fields, not PUT.
    const { upload_url, fields, file_url } = await this.presign(contentType);
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append("file", {
      uri: localUri,
      type: contentType,
      name: `photo.${contentType.split("/")[1]}`,
    } as unknown as Blob);
    const res = await fetch(upload_url, { method: "POST", body: form });
    if (!res.ok) {
      const err = new Error(`S3 upload ${res.status}`) as Error & {
        s3Status?: number;
      };
      err.s3Status = res.status;
      throw err;
    }
    await api.post(
      `/toilets/${toiletId}/photos`,
      { url: file_url },
      true,
    );
  },
};

export type { NearbyToilet };
