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
  address: string | null;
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
  sort: "distance" | "smart" | "rating";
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
