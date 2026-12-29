import type { Permission, Role } from "./permissions";

export interface ApiProblem {
  title: string;
  status: number;
  detail?: string;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminProfile {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  permissions: Permission[];
  createdAt: string;
  lastLoginAt: string | null;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface UpdateProfilePayload {
  name: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordResponse {
  message: string;
}

export interface AdminListItem {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AdminCreatePayload {
  email: string;
  name: string;
  password: string;
  role: Role;
}

export interface AdminUpdatePayload {
  name?: string;
  role?: Role;
  isActive?: boolean;
}

export interface AdminResetPasswordPayload {
  newPassword: string;
}

export type ToiletStatus = "ACTIVE" | "HIDDEN";

export type VerificationStatus =
  | "UNVERIFIED"
  | "COMMUNITY_VERIFIED"
  | "ADMIN_VERIFIED"
  | "REPORTED"
  | "CLOSED";

export type ToiletType =
  | "PUBLIC"
  | "MALL"
  | "RESTAURANT"
  | "CAFE"
  | "CONVENIENCE_STORE"
  | "GAS_STATION"
  | "TRANSPORT"
  | "PARK"
  | "HOSPITAL"
  | "OTHER";

export type Gender = "MALE" | "FEMALE" | "UNISEX";

export type PhotoStatus = "ACTIVE" | "HIDDEN" | "DELETED";

export type ReportStatus = "OPEN" | "RESOLVED" | "DISMISSED";

export type ReportType =
  | "CLOSED"
  | "WRONG_LOCATION"
  | "WRONG_INFORMATION"
  | "NO_TOILET"
  | "DIRTY"
  | "NOT_ACCESSIBLE"
  | "DUPLICATE"
  | "OTHER";

export type UserActivityKind = "REVIEW" | "PHOTO" | "REPORT";

export interface ToiletListItem {
  id: string;
  name: string | null;
  latitude: number;
  longitude: number;
  address: string | null;
  ward: string | null;
  landmarks: string | null;
  toiletType: ToiletType | null;
  gender: Gender | null;
  isFree: boolean | null;
  isOpen24h: boolean | null;
  openingHours: string | null;
  openingTime: string | null;
  closingTime: string | null;
  rating: number | null;
  cleanlinessScore: number | null;
  reviewCount: number;
  source: string | null;
  sourceId: string | null;
  status: ToiletStatus;
  verificationStatus: VerificationStatus;
  activePhotoCount: number;
  createdAt: string | null;
  updatedAt: string | null;
  lastVerifiedAt: string | null;
}

export interface ToiletDetail extends ToiletListItem {
  content: string | null;
  wheelchair: boolean | null;
  babyChanging: boolean | null;
  bidet: boolean | null;
  shower: boolean | null;
  hasParking: boolean | null;
  createdBy: string | null;
  photos: ToiletPhoto[];
  reviews: Review[];
  reports: Report[];
}

export interface ToiletWritePayload {
  name?: string | null;
  address?: string | null;
  ward?: string | null;
  landmarks?: string | null;
  latitude: number;
  longitude: number;
  content?: string | null;
  toiletType?: ToiletType | null;
  gender?: Gender | null;
  isFree?: boolean | null;
  isOpen24h?: boolean | null;
  openingHours?: string | null;
  openingTime?: string | null;
  closingTime?: string | null;
  wheelchair?: boolean | null;
  babyChanging?: boolean | null;
  bidet?: boolean | null;
  shower?: boolean | null;
  hasParking?: boolean | null;
  source?: string | null;
  sourceId?: string | null;
  status?: ToiletStatus | null;
  verificationStatus?: VerificationStatus | null;
  rating?: number | null;
  cleanlinessScore?: number | null;
  reviewCount?: number | null;
}

export interface ToiletStatusPayload {
  status?: ToiletStatus;
  verificationStatus?: VerificationStatus;
}

export interface ToiletStatusResponse {
  id: string;
  status: ToiletStatus;
  verificationStatus: VerificationStatus;
}

export type ParkingKind = "motorbike" | "car" | "mixed";

export type ParkingStatus = "ACTIVE" | "HIDDEN";

export interface Parking {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  kind: ParkingKind;
  fee: boolean | null;
  covered: boolean | null;
  capacity: number | null;
  source: string;
  sourceId: string | null;
  status: ParkingStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ParkingWritePayload {
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  kind: ParkingKind;
  fee: boolean | null;
  covered: boolean | null;
  capacity: number | null;
  source: string | null;
  sourceId: string | null;
  status: ParkingStatus;
}

export interface ToiletPhoto {
  id: string;
  toiletId: string;
  userId: string;
  url: string;
  thumbnailUrl: string | null;
  reviewId: string | null;
  status: PhotoStatus;
  createdAt: string;
}

export interface PhotoStatusPayload {
  status: PhotoStatus;
}

export interface Review {
  id: string;
  toiletId: string;
  toiletName: string | null;
  userId: string;
  userName: string | null;
  rating: number;
  cleanliness: number | null;
  comment: string | null;
  visitedAt: string | null;
  createdAt: string;
  photos: ToiletPhoto[];
}

export interface Report {
  id: string;
  toiletId: string;
  toiletName: string | null;
  toiletAddress: string | null;
  userId: string;
  userName: string | null;
  type: ReportType;
  comment: string | null;
  status: ReportStatus;
  createdAt: string;
}

export interface ReportStatusUpdatePayload {
  status: ReportStatus;
  note?: string | null;
  toiletStatus?: ToiletStatus | null;
  verificationStatus?: VerificationStatus | null;
}

export interface DashboardStats {
  totalToilets: number;
  activeToilets: number;
  hiddenToilets: number;
  verifiedToilets: number;
  openReports: number;
  totalReports: number;
  totalReviews: number;
  totalUsers: number;
  activePhotos: number;
}

export interface DashboardResponse {
  stats: DashboardStats;
  recentOpenReports: Report[];
  recentToilets: ToiletListItem[];
}

export interface ImportError {
  row: number;
  field: string | null;
  message: string;
}

export interface ImportResult {
  totalRows: number;
  creates: number;
  updates: number;
  errors: ImportError[];
}

export interface OpenSearchSyncResult {
  indexed: number;
  batches: number;
  syncedAt: string;
}

export interface UserListItem {
  id: string;
  email: string;
  name: string | null;
  createdAt: string | null;
  reviewCount: number;
  photoCount: number;
  reportCount: number;
}

export interface UserActivity {
  kind: UserActivityKind;
  id: string;
  toiletId: string;
  toiletName: string | null;
  rating: number | null;
  comment: string | null;
  type: ReportType | null;
  status: string | null;
  url: string | null;
  createdAt: string;
}

export interface UserDetail extends UserListItem {
  recentActivity: UserActivity[];
}

export interface UserSession {
  id: string;
  userId: string;
  email: string;
  userName: string | null;
  deviceId: string | null;
  deviceName: string | null;
  platform: string | null;
  appVersion: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  inApp: boolean;
}

export interface RevokeAllSessionsResult {
  revokedSessions: number;
  affectedUsers: number;
}

export interface Province {
  code: number;
  name: string;
  codename: string | null;
  divisionType: string | null;
  phoneCode: number | null;
  latitude: number | null;
  longitude: number | null;
  wardCount: number;
}

export interface ProvinceCreatePayload {
  code: number;
  name: string;
  codename?: string | null;
  divisionType?: string | null;
  phoneCode?: number | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface ProvinceUpdatePayload {
  name: string;
  codename?: string | null;
  divisionType?: string | null;
  phoneCode?: number | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface Ward {
  code: number;
  name: string;
  codename: string | null;
  divisionType: string | null;
  provinceCode: number;
  latitude: number | null;
  longitude: number | null;
}

export interface WardCreatePayload {
  code: number;
  name: string;
  codename?: string | null;
  divisionType?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface WardUpdatePayload {
  name: string;
  codename?: string | null;
  divisionType?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface AuditLog {
  id: number;
  adminUserId: string | null;
  adminEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string | null;
  metadata: unknown;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export type AffiliateStatus = "ACTIVE" | "HIDDEN";

export type AffiliateArtworkKey =
  | "AFFILIATE_HERO"
  | "AFFILIATE_COLLECTION_WC"
  | "AFFILIATE_COLLECTION_TRAVEL"
  | "AFFILIATE_COLLECTION_MOTO"
  | "AFFILIATE_EMPTY";

export interface AffiliateCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageKey: string | null;
  displayOrder: number;
  status: AffiliateStatus;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateCategoryWritePayload {
  name: string;
  slug: string | null;
  description: string | null;
  imageKey: string | null;
  displayOrder: number;
  status: AffiliateStatus;
}

export interface AffiliateProvider {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string;
  allowedDomains: string;
  status: AffiliateStatus;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateProviderWritePayload {
  name: string;
  slug: string | null;
  websiteUrl: string;
  allowedDomains: string;
  status: AffiliateStatus;
}

export interface AffiliateProductAdmin {
  id: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  providerId: string;
  providerName: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  affiliateUrl: string;
  priceOriginal: number | null;
  priceSale: number | null;
  commissionRate: number | null;
  reason: string;
  ctaLabel: string;
  featured: boolean;
  displayOrder: number;
  status: AffiliateStatus;
  startsAt: string | null;
  endsAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  viewCount: number;
  clickCount: number;
}

export interface AffiliateProductWritePayload {
  categoryId: string;
  providerId: string;
  name: string;
  slug: string | null;
  shortDescription: string;
  description: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  affiliateUrl: string;
  priceOriginal: number | null;
  priceSale: number | null;
  commissionRate: number | null;
  reason: string;
  ctaLabel: string | null;
  featured: boolean;
  displayOrder: number;
  status: AffiliateStatus;
  startsAt: string | null;
  endsAt: string | null;
}

export interface AffiliateTopProduct {
  productId: string;
  name: string;
  slug: string;
  viewCount: number;
  clickCount: number;
  clickThroughRate: number;
}

export interface AffiliateStats {
  days: number;
  totalProducts: number;
  activeProducts: number;
  hiddenProducts: number;
  featuredProducts: number;
  totalCategories: number;
  activeCategories: number;
  totalProviders: number;
  activeProviders: number;
  totalViews: number;
  totalClicks: number;
  periodViews: number;
  periodClicks: number;
  periodClickThroughRate: number;
  topProducts: AffiliateTopProduct[];
} 

