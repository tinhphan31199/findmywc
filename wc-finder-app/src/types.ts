// Mirror of backend shapes (spec sections 9, 10, 13, 14).

export type VerificationStatus =
  | "UNVERIFIED"
  | "COMMUNITY_VERIFIED"
  | "ADMIN_VERIFIED"
  | "REPORTED"
  | "CLOSED";

export interface NearbyToilet {
  id: string;
  name: string | null;
  toilet_type?: string | null;
  address?: string | null;
  latitude: number;
  longitude: number;
  distance_meters: number;
  walking_minutes: number;
  is_free: boolean | null;
  open_now: boolean | null;
  rating: number | null;
  review_count?: number | null;
  verification_status: VerificationStatus;
  last_verified_at?: string | null;
}

export interface NearbyResponse {
  items: NearbyToilet[];
  total: number;
}

export interface ToiletFeatures {
  wheelchair: boolean | null;
  baby_changing: boolean | null;
  bidet: boolean | null;
  shower: boolean | null;
  male?: boolean | null;
  female?: boolean | null;
  unisex?: boolean | null;
}

export interface ToiletDetail {
  id: string;
  name: string | null;
  toilet_type?: string | null;
  // Nguồn dữ liệu gốc (GOOGLE_MAPS / OSM / WCWAY / COMMUNITY / AI).
  source?: string | null;
  address: string | null;
  content: string | null;
  gender: string | null;
  location: { latitude: number | null; longitude: number | null };
  rating: number | null;
  review_count: number;
  is_free: boolean | null;
  open_now: boolean | null;
  opening_hours: string | null;
  features: ToiletFeatures;
  verification: { status: VerificationStatus; last_verified_at: string | null };
  photos: string[];
}

export interface NearbyFilters {
  radius: number;
  free_only?: boolean;
  wheelchair?: boolean;
  gender?: string;
  open_now?: boolean;
  // Lọc theo loại địa điểm (enum BE, vd "GAS_STATION" = cây xăng).
  toilet_type?: string;
  sort: "distance" | "smart" | "rating";
}

// Administrative lookup (BE /provinces, /wards).
export interface Province {
  code: number;
  name: string;
  codename: string | null;
  division_type: string | null;
  phone_code: number | null;
  latitude: number | null;
  longitude: number | null;
}

export interface Ward {
  code: number;
  name: string;
  codename: string | null;
  division_type: string | null;
  province_code: number;
  latitude: number | null;
  longitude: number | null;
}

export interface WardDetail extends Ward {
  province: { code: number; name: string } | null;
}

// Area picked in FilterSheet: flies the map, nearby reloads by new center.
export interface AreaSelection {
  provinceCode: number;
  provinceName: string;
  wardCode: number | null;
  wardName: string | null;
  latitude: number;
  longitude: number;
}

// AI scan via Gemini (BE POST /toilets/ai-scan).
export interface AiScannedToilet {
  id?: string | null;
  name: string | null;
  address: string | null;
  opening_hours: string | null;
  description: string | null;
  coordinates?: [number, number] | number[] | null;
}

export interface AiScanResponse {
  location: string;
  model?: string | null;
  items: AiScannedToilet[];
  total: number;
  saved?: number;
  skipped?: number;
  geocoded?: number;
  dropped_far?: number;
  raw_text?: string | null;
}

// Quét AI bất đồng bộ: POST trả job ngay, FE poll GET job mỗi 2s.
export type AiScanJobStatus = "queued" | "running" | "done" | "failed";

export interface AiScanAccepted {
  job_id: string;
  status: AiScanJobStatus;
}

export interface AiScanJob {
  job_id: string;
  status: AiScanJobStatus;
  location: string;
  model?: string | null;
  items: AiScannedToilet[];
  total: number;
  saved?: number;
  skipped?: number;
  geocoded?: number;
  dropped_far?: number;
  error?: string | null;
}

export interface ReviewInput {
  rating: number;
  cleanliness?: number;
  comment?: string;
  visited_at?: string;
}

export interface ReviewItem {
  id: string;
  rating: number;
  cleanliness: number | null;
  comment: string | null;
  created_at: string | null;
  user: { id: string; name: string | null; email: string | null } | null;
  photos: { id: string; url: string }[];
}

export type ReportType =
  | "CLOSED"
  | "WRONG_LOCATION"
  | "WRONG_INFORMATION"
  | "NO_TOILET"
  | "DIRTY"
  | "NOT_ACCESSIBLE"
  | "DUPLICATE"
  | "OTHER";

export interface PhotoItem {
  id: string;
  url: string;
}
