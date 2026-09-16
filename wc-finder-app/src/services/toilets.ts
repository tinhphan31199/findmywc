import { api } from "./api";
import type {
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
  nearby(lat: number, lng: number, f: NearbyFilters): Promise<NearbyResponse> {
    return api.get<NearbyResponse>(
      `/toilets/nearby?${query({
        lat,
        lng,
        radius: f.radius,
        limit: 50,
        free_only: f.free_only,
        wheelchair: f.wheelchair,
        gender: f.gender,
        open_now: f.open_now,
        sort: f.sort,
      })}`,
    );
  },

  detail(id: string, lat?: number, lng?: number): Promise<ToiletDetail> {
    const qs = lat !== undefined && lng !== undefined ? `?lat=${lat}&lng=${lng}` : "";
    return api.get<ToiletDetail>(`/toilets/${id}${qs}`);
  },

  duplicates(lat: number, lng: number) {
    return api.get<NearbyResponse>(
      `/toilets/duplicates?${query({ lat, lng })}`,
    );
  },

  aiScan(location: string, latitude?: number, longitude?: number, limit = 10) {
    return api.post<AiScanResponse>("/toilets/ai-scan", {
      location,
      latitude,
      longitude,
      limit,
    });
  },

  create(payload: {
    name?: string;
    latitude: number;
    longitude: number;
    address?: string;
    type?: string;
    is_free?: boolean;
    features?: Record<string, boolean>;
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

  listReviews(id: string, limit = 20) {
    return api.get<{ items: ReviewItem[]; total: number }>(
      `/toilets/${id}/reviews?${query({ limit })}`,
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
      `/toilets/${id}/photos`,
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
    if (!res.ok) throw new Error(`Upload ${res.status}`);
    await api.post(
      `/toilets/${toiletId}/photos`,
      { url: file_url },
      true,
    );
  },
};

export type { NearbyToilet };
