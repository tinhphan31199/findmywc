"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import ModerationPanel from "@/components/ModerationPanel";
import PageHeader from "@/components/PageHeader";
import PhotoManager from "@/components/PhotoManager";
import ReviewPhotoStrip from "@/components/ReviewPhotoStrip";
import Skeleton from "@/components/Skeleton";
import {
  ReportStatusBadge,
  ReportTypeBadge,
  ToiletStatusBadge,
  VerificationStatusBadge,
} from "@/components/StatusBadge";
import ToiletForm from "@/components/ToiletForm";
import { useToast } from "@/components/ToastProvider";
import {
  IconChevronLeft,
  IconChevronRight,
  IconEdit,
  IconExternal,
  IconLock,
  IconRefresh,
  IconStar,
  IconTrash,
} from "@/components/icons";
import { ApiError, adminFetch, errorMessage } from "@/lib/client";
import {
  formatCoordinate,
  formatDate,
  formatDateTime,
  formatNumber,
  genderLabel,
  shortId,
  toiletTypeLabel,
} from "@/lib/format";
import type {
  Report,
  Review,
  ToiletDetail,
  ToiletStatusResponse,
} from "@/lib/types";

function formatOpeningSchedule(toilet: ToiletDetail): string | null {
  const openingTime = toilet.openingTime?.trim();
  const closingTime = toilet.closingTime?.trim();
  const openingHours = toilet.openingHours?.trim();
  const range =
    openingTime && closingTime
      ? `${openingTime} – ${closingTime}`
      : openingTime
        ? `Từ ${openingTime}`
        : closingTime
          ? `Đến ${closingTime}`
          : null;
  if (range && openingHours) {
    return `${range} · ${openingHours}`;
  }
  return range || openingHours || null;
}

function triStateLabel(
  value: boolean | null,
  yes: string,
  no: string,
): string {
  if (value === true) {
    return yes;
  }
  if (value === false) {
    return no;
  }
  return "Chưa rõ";
}

function buildOsmUrl(latitude: number, longitude: number): string | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
}

function reviewerName(review: Review): string {
  return (
    review.userName?.trim() || `Người dùng #${shortId(review.userId, 8)}`
  );
}

function InfoItem({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <dt className="text-[0.66rem] font-semibold tracking-[0.08em] text-muted uppercase">
        {label}
      </dt>
      <dd className="mt-1 text-sm leading-relaxed text-ink-soft">
        {children}
      </dd>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface-muted/60 px-3 py-2.5">
      <p className="text-[0.64rem] font-semibold tracking-[0.08em] text-muted uppercase">
        {label}
      </p>
      <p className="metric-value mt-1 text-lg font-semibold text-ink">
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[0.68rem] text-muted">{hint}</p> : null}
    </div>
  );
}

function FacilityItem({
  label,
  value,
}: {
  label: string;
  value: boolean | null;
}) {
  const toneClass =
    value === true
      ? "border-moss/25 bg-moss-soft/60 text-[#2f6540]"
      : value === false
        ? "border-line bg-surface-muted text-ink-soft"
        : "border-dashed border-line bg-surface text-muted";
  return (
    <div className={`rounded-xl border px-3 py-2 ${toneClass}`}>
      <dt className="text-[0.7rem] font-medium opacity-90">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold">
        {value === true ? "Có" : value === false ? "Không" : "Chưa rõ"}
      </dd>
    </div>
  );
}

function ToiletOverview({ toilet }: { toilet: ToiletDetail }) {
  const osmUrl = buildOsmUrl(toilet.latitude, toilet.longitude);
  const openReports = toilet.reports.filter(
    (report) => report.status === "OPEN",
  ).length;
  const schedule = formatOpeningSchedule(toilet);

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="page-kicker">Hồ sơ địa điểm</p>
          <h2 className="panel-title mt-1">Thông tin WC</h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <ToiletStatusBadge status={toilet.status} />
          <VerificationStatusBadge status={toilet.verificationStatus} />
        </div>
      </div>

      <div className="space-y-6 p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryStat
            label="Điểm đánh giá"
            value={toilet.rating !== null ? toilet.rating.toFixed(1) : "—"}
            hint={`${formatNumber(toilet.reviewCount)} đánh giá`}
          />
          <SummaryStat
            label="Điểm sạch sẽ"
            value={
              toilet.cleanlinessScore !== null
                ? toilet.cleanlinessScore.toFixed(1)
                : "—"
            }
            hint="Trung bình cộng đồng"
          />
          <SummaryStat
            label="Ảnh hiển thị"
            value={formatNumber(toilet.activePhotoCount)}
            hint={`${formatNumber(toilet.photos.length)} ảnh tổng`}
          />
          <SummaryStat
            label="Báo cáo"
            value={formatNumber(toilet.reports.length)}
            hint={`${formatNumber(openReports)} đang mở`}
          />
        </div>

        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem
            label="Tên địa điểm"
            className="sm:col-span-2 lg:col-span-3"
          >
            {toilet.name?.trim() || "WC chưa đặt tên"}
          </InfoItem>
          <InfoItem label="Địa chỉ" className="sm:col-span-2">
            {toilet.address?.trim() || "Chưa có địa chỉ"}
          </InfoItem>
          <InfoItem label="Phường / xã">
            {toilet.ward?.trim() || "Chưa có phường / xã"}
          </InfoItem>
          <InfoItem label="Địa danh nổi tiếng" className="sm:col-span-2">
            {toilet.landmarks?.trim() || "Chưa có địa danh"}
          </InfoItem>
          <InfoItem label="Tọa độ">
            <span className="mono-code block text-[0.78rem] break-all">
              {formatCoordinate(toilet.latitude)},{" "}
              {formatCoordinate(toilet.longitude)}
            </span>
            {osmUrl ? (
              <a
                href={osmUrl}
                target="_blank"
                rel="noreferrer"
                className="link-underline mt-1 inline-flex items-center gap-1 text-xs"
              >
                Mở trên OpenStreetMap
                <IconExternal className="h-3 w-3" />
              </a>
            ) : null}
          </InfoItem>
          <InfoItem label="Loại WC">
            {toilet.toiletType
              ? toiletTypeLabel(toilet.toiletType)
              : "Chưa phân loại"}
          </InfoItem>
          <InfoItem label="Giới tính">
            {toilet.gender ? genderLabel(toilet.gender) : "Không chỉ định"}
          </InfoItem>
          <InfoItem label="Chi phí">
            {triStateLabel(toilet.isFree, "Miễn phí", "Có thu phí")}
          </InfoItem>
          <InfoItem label="Giờ mở cửa">
            {triStateLabel(
              toilet.isOpen24h,
              "Mở 24/7",
              "Có giờ mở cửa",
            )}
          </InfoItem>
          <InfoItem label="Khung giờ / ghi chú" className="sm:col-span-2">
            {schedule ?? "Chưa có thông tin"}
          </InfoItem>
          <InfoItem label="Mã WC" className="sm:col-span-2 lg:col-span-3">
            <span className="mono-code text-[0.74rem] break-all">
              {toilet.id}
            </span>
          </InfoItem>
        </dl>

        <div className="border-t border-line pt-4">
          <h3 className="text-xs font-semibold tracking-[0.08em] text-muted uppercase">
            Tiện ích
          </h3>
          <dl className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <FacilityItem label="Lối vào xe lăn" value={toilet.wheelchair} />
            <FacilityItem label="Bàn thay tã" value={toilet.babyChanging} />
            <FacilityItem label="Vòi xịt" value={toilet.bidet} />
            <FacilityItem label="Phòng tắm" value={toilet.shower} />
            <FacilityItem label="Có thể gửi xe" value={toilet.hasParking} />
          </dl>
        </div>

        <div className="border-t border-line pt-4">
          <h3 className="text-xs font-semibold tracking-[0.08em] text-muted uppercase">
            Mô tả
          </h3>
          {toilet.content?.trim() ? (
            <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink-soft">
              {toilet.content}
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted">
              Chưa có mô tả cho địa điểm này.
            </p>
          )}
        </div>

        <div className="border-t border-line pt-4">
          <h3 className="text-xs font-semibold tracking-[0.08em] text-muted uppercase">
            Dữ liệu nguồn
          </h3>
          <dl className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoItem label="Nguồn dữ liệu">
              {toilet.source?.trim() || "—"}
            </InfoItem>
            <InfoItem label="Mã nguồn">
              {toilet.sourceId?.trim() ? (
                <span className="mono-code text-[0.76rem] break-all">
                  {toilet.sourceId}
                </span>
              ) : (
                "—"
              )}
            </InfoItem>
            <InfoItem label="Người tạo">
              {toilet.createdBy ? (
                <span className="mono-code text-[0.74rem] break-all">
                  {toilet.createdBy}
                </span>
              ) : (
                "—"
              )}
            </InfoItem>
            <InfoItem label="Ngày tạo">
              {formatDateTime(toilet.createdAt)}
            </InfoItem>
            <InfoItem label="Cập nhật lần cuối">
              {formatDateTime(toilet.updatedAt)}
            </InfoItem>
            <InfoItem label="Xác minh gần nhất">
              {formatDateTime(toilet.lastVerifiedAt)}
            </InfoItem>
          </dl>
        </div>
      </div>
    </section>
  );
}

function RelatedReports({
  toiletId,
  reports,
  canViewUsers,
}: {
  toiletId: string;
  reports: Report[];
  canViewUsers: boolean;
}) {
  const openCount = reports.filter((report) => report.status === "OPEN").length;
  return (
    <section className="panel flex min-w-0 flex-col">
      <div className="panel-heading">
        <div>
          <p className="page-kicker">Báo cáo</p>
          <h2 className="panel-title mt-1">Báo cáo liên quan</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono-code text-[0.68rem] text-muted">
            {openCount} mở / {reports.length}
          </span>
          <Link
            href={`/reports?toiletId=${encodeURIComponent(toiletId)}`}
            className="btn btn-secondary btn-sm"
          >
            Trang báo cáo
            <IconChevronRight />
          </Link>
        </div>
      </div>
      {reports.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">
          Chưa có báo cáo nào cho WC này.
        </p>
      ) : (
        <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto">
          {reports.map((report) => (
            <li key={report.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <ReportTypeBadge type={report.type} />
                <ReportStatusBadge status={report.status} />
                <span className="mono-code ml-auto text-[0.62rem] text-muted">
                  {formatDateTime(report.createdAt)}
                </span>
              </div>
              {report.comment?.trim() ? (
                <p className="mt-2 text-xs leading-relaxed whitespace-pre-line text-ink-soft">
                  {report.comment}
                </p>
              ) : null}
              <p className="mt-1.5 text-[0.68rem] text-muted">
                Gửi bởi{" "}
                {canViewUsers ? (
                  <Link
                    href={`/users/${encodeURIComponent(report.userId)}`}
                    className="link-underline"
                  >
                    {report.userName?.trim() ||
                      `Người dùng #${shortId(report.userId, 8)}`}
                  </Link>
                ) : (
                  <span className="font-medium text-ink-soft">
                    {report.userName?.trim() ||
                      `Người dùng #${shortId(report.userId, 8)}`}
                  </span>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RelatedReviews({
  reviews,
  canDelete,
  canViewUsers,
  onDelete,
}: {
  reviews: Review[];
  canDelete: boolean;
  canViewUsers: boolean;
  onDelete: (review: Review) => void;
}) {
  return (
    <section className="panel flex min-w-0 flex-col">
      <div className="panel-heading">
        <div>
          <p className="page-kicker">Đánh giá</p>
          <h2 className="panel-title mt-1">Đánh giá gần đây</h2>
        </div>
        <span className="mono-code text-[0.68rem] text-muted">
          {formatNumber(reviews.length)} đánh giá
        </span>
      </div>
      {reviews.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">
          Chưa có đánh giá nào cho WC này.
        </p>
      ) : (
        <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto">
          {reviews.map((review) => {
            const name = reviewerName(review);
            return (
              <li key={review.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink">
                        <IconStar className="h-3.5 w-3.5 text-amber" />
                        {review.rating.toFixed(1)}
                      </span>
                      {review.cleanliness !== null ? (
                        <span className="text-[0.68rem] text-muted">
                          Sạch sẽ {review.cleanliness.toFixed(1)}
                        </span>
                      ) : null}
                      <span className="mono-code text-[0.62rem] text-muted">
                        {formatDateTime(review.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {canViewUsers ? (
                        <Link
                          href={`/users/${encodeURIComponent(review.userId)}`}
                          className="link-underline"
                        >
                          {name}
                        </Link>
                      ) : (
                        <span className="font-medium text-ink-soft">
                          {name}
                        </span>
                      )}
                      {review.visitedAt
                        ? ` · Ghé thăm ${formatDate(review.visitedAt)}`
                        : ""}
                    </p>
                  </div>
                  {canDelete ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-coral hover:bg-coral-soft"
                      onClick={() => onDelete(review)}
                      aria-label={`Xoá đánh giá của ${name}`}
                    >
                      <IconTrash />
                      Xoá
                    </button>
                  ) : null}
                </div>
                {review.comment?.trim() ? (
                  <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink-soft">
                    {review.comment.trim()}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-muted italic">
                    Không có nhận xét.
                  </p>
                )}
                <ReviewPhotoStrip
                  photos={review.photos ?? []}
                  className="mt-2"
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ToiletDetailLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Đang tải chi tiết WC"
    >
      <div className="space-y-3">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-9 w-80 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <div className="panel space-y-4 p-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-16 w-full" />
              ))}
            </div>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="panel p-5">
            <Skeleton className="h-5 w-40" />
            <div className="mt-4 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-36 w-full" />
            </div>
          </div>
        </div>
        <div className="min-w-0 space-y-5">
          <div className="panel space-y-3 p-5">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
          <div className="panel space-y-3 p-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ToiletDetailPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const { toast } = useToast();

  const canRead = can("toilets.read");
  const canWrite = can("toilets.write");
  const canDelete = can("toilets.delete");
  const canModerate = can("toilets.moderate");
  const canModeratePhotos = can("photos.moderate");
  const canReadReviews = can("reviews.read");
  const canDeleteReviews = can("reviews.delete");
  const canReadReports = can("reports.read");
  const canReadUsers = can("users.read");

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [reviewToDelete, setReviewToDelete] = useState<Review | null>(null);
  const [deletingReview, setDeletingReview] = useState(false);
  const [deleteReviewError, setDeleteReviewError] = useState<string | null>(
    null,
  );

  const detailQuery = useQuery({
    queryKey: ["toilet", id],
    queryFn: () =>
      adminFetch<ToiletDetail>(
        `/api/admin/toilets/${encodeURIComponent(id)}`,
      ),
    enabled: canRead && Boolean(id),
  });

  const detail = detailQuery.data;
  const isRefreshing = detailQuery.isFetching && !detailQuery.isLoading;

  async function handleSaved(updated: ToiletDetail) {
    queryClient.setQueryData(["toilet", id], updated);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["toilets"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    ]).catch(() => {});
    toast("Đã lưu thay đổi.", "success");
  }

  async function handleModerationUpdated(response: ToiletStatusResponse) {
    queryClient.setQueryData<ToiletDetail>(["toilet", id], (current) =>
      current
        ? {
            ...current,
            status: response.status,
            verificationStatus: response.verificationStatus,
          }
        : current,
    );
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["toilet", id] }),
      queryClient.invalidateQueries({ queryKey: ["toilets"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    ]).catch(() => {});
  }

  async function handlePhotoChanged() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["toilet", id] }),
      queryClient.invalidateQueries({ queryKey: ["toilets"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    ]).catch(() => {});
  }

  async function handleDeleteToilet() {
    if (!detail || deleting) {
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    const toiletId = detail.id;
    try {
      await adminFetch<void>(
        `/api/admin/toilets/${encodeURIComponent(toiletId)}`,
        { method: "DELETE" },
      );
      setDeleteOpen(false);
      toast("Đã xoá WC.", "success");
      queryClient.removeQueries({ queryKey: ["toilet", toiletId] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["toilets"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]).catch(() => {});
      router.replace("/toilets");
    } catch (cause) {
      setDeleteError(errorMessage(cause, "Không thể xoá WC. Vui lòng thử lại."));
    } finally {
      setDeleting(false);
    }
  }

  async function handleDeleteReview() {
    if (!reviewToDelete || deletingReview) {
      return;
    }
    setDeletingReview(true);
    setDeleteReviewError(null);
    const target = reviewToDelete;
    try {
      await adminFetch<void>(
        `/api/admin/reviews/${encodeURIComponent(target.id)}`,
        { method: "DELETE" },
      );
      setReviewToDelete(null);
      toast("Đã xoá đánh giá.", "success");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["toilet", id] }),
        queryClient.invalidateQueries({ queryKey: ["toilets"] }),
        queryClient.invalidateQueries({ queryKey: ["reviews"] }),
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]).catch(() => {});
    } catch (cause) {
      setDeleteReviewError(
        errorMessage(cause, "Không thể xoá đánh giá. Vui lòng thử lại."),
      );
    } finally {
      setDeletingReview(false);
    }
  }

  if (!canRead) {
    return (
      <div>
        <PageHeader
          kicker="WC Finder · Hồ sơ địa điểm"
          title="Chi tiết WC"
          description="Xem thông tin, ảnh, đánh giá và báo cáo của một địa điểm WC."
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền xem WC"
          description="Vai trò của bạn không được phép xem chi tiết địa điểm WC. Liên hệ quản trị viên nếu bạn cần quyền này."
          action={
            <Link href="/toilets" className="btn btn-secondary btn-sm">
              <IconChevronLeft />
              Quay lại danh sách
            </Link>
          }
        />
      </div>
    );
  }

  if (detailQuery.isLoading) {
    return <ToiletDetailLoading />;
  }

  if (detailQuery.isError || !detail) {
    const notFound =
      detailQuery.error instanceof ApiError &&
      detailQuery.error.status === 404;
    return (
      <div>
        <div className="mb-3">
          <Link
            href="/toilets"
            className="btn btn-ghost btn-sm -ml-2"
          >
            <IconChevronLeft />
            Danh sách WC
          </Link>
        </div>
        <PageHeader
          kicker="WC Finder · Hồ sơ địa điểm"
          title={notFound ? "Không tìm thấy WC" : "Không thể tải WC"}
          description={
            notFound
              ? "Địa điểm này có thể đã bị xoá hoặc đường dẫn không đúng."
              : "Không thể tải hồ sơ địa điểm từ máy chủ."
          }
        />
        <ErrorState
          className="mt-6"
          title={
            notFound ? "Không tìm thấy WC" : "Không thể tải chi tiết WC"
          }
          message={
            notFound
              ? errorMessage(detailQuery.error, "Không tìm thấy WC.")
              : errorMessage(
                  detailQuery.error,
                  "Không thể tải chi tiết WC. Vui lòng thử lại.",
                )
          }
          onRetry={
            notFound ? undefined : () => void detailQuery.refetch()
          }
        />
      </div>
    );
  }

  const displayName = detail.name?.trim() || "WC chưa đặt tên";
  const deletePhrase = detail.name?.trim() || detail.id;

  return (
    <div>
      <div className="mb-3">
        <Link href="/toilets" className="btn btn-ghost btn-sm -ml-2">
          <IconChevronLeft />
          Danh sách WC
        </Link>
      </div>

      <PageHeader
        kicker="WC Finder · Hồ sơ địa điểm"
        title={displayName}
        description={detail.address?.trim() || "Chưa có địa chỉ"}
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void detailQuery.refetch()}
              disabled={detailQuery.isFetching}
            >
              <IconRefresh
                className={isRefreshing ? "animate-spin" : undefined}
              />
              {isRefreshing ? "Đang làm mới…" : "Làm mới"}
            </button>
            {canWrite ? (
              <a href="#toilet-form" className="btn btn-primary btn-sm">
                <IconEdit />
                Chỉnh sửa
              </a>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <ToiletOverview toilet={detail} />
          {canWrite ? (
            <ToiletForm
              key={detail.id}
              mode="edit"
              initial={detail}
              onSaved={handleSaved}
            />
          ) : null}
        </div>

        <aside className="min-w-0 space-y-5">
          <ModerationPanel
            toilet={{
              id: detail.id,
              status: detail.status,
              verificationStatus: detail.verificationStatus,
            }}
            canModerate={canModerate}
            onUpdated={handleModerationUpdated}
          />
          <PhotoManager
            toiletId={detail.id}
            photos={detail.photos}
            canUpload={canWrite}
            canModerate={canModeratePhotos}
            onChanged={handlePhotoChanged}
          />
          {canDelete ? (
            <section className="panel border-coral/30">
              <div className="panel-heading">
                <div>
                  <p className="page-kicker text-coral">Vùng nguy hiểm</p>
                  <h2 className="panel-title mt-1">Xoá vĩnh viễn WC</h2>
                </div>
              </div>
              <div className="space-y-3 p-4">
                <p className="text-xs leading-relaxed text-muted">
                  Xoá địa điểm sẽ xoá luôn toàn bộ ảnh, đánh giá và báo cáo gắn
                  với WC này. Thao tác không thể hoàn tác.
                </p>
                <button
                  type="button"
                  className="btn btn-danger btn-sm btn-block"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteOpen(true);
                  }}
                >
                  <IconTrash />
                  Xoá WC này
                </button>
              </div>
            </section>
          ) : null}
        </aside>
      </div>

      {canReadReviews || canReadReports ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {canReadReviews ? (
            <RelatedReviews
              reviews={detail.reviews}
              canDelete={canDeleteReviews}
              canViewUsers={canReadUsers}
              onDelete={(review) => {
                setDeleteReviewError(null);
                setReviewToDelete(review);
              }}
            />
          ) : null}
          {canReadReports ? (
            <RelatedReports
              toiletId={detail.id}
              reports={detail.reports}
              canViewUsers={canReadUsers}
            />
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        title="Xoá vĩnh viễn WC?"
        description={
          <div className="space-y-2">
            <p>
              Toàn bộ ảnh ({formatNumber(detail.photos.length)}), đánh giá (
              {formatNumber(detail.reviews.length)}) và báo cáo (
              {formatNumber(detail.reports.length)}) của{" "}
              <strong className="font-semibold text-ink">
                {displayName}
              </strong>{" "}
              sẽ bị xoá và không thể khôi phục.
            </p>
            <p className="text-xs text-muted">
              Ảnh trên kho lưu trữ S3 cũng sẽ được dọn dẹp.
            </p>
          </div>
        }
        confirmLabel="Xoá vĩnh viễn"
        cancelLabel="Huỷ"
        tone="danger"
        isPending={deleting}
        error={deleteError}
        confirmPhrase={deletePhrase}
        onConfirm={handleDeleteToilet}
        onClose={() => {
          if (!deleting) {
            setDeleteOpen(false);
            setDeleteError(null);
          }
        }}
      />

      <ConfirmDialog
        open={reviewToDelete !== null}
        title="Xoá đánh giá này?"
        description={
          reviewToDelete ? (
            <p>
              Đánh giá {reviewToDelete.rating.toFixed(1)} sao của{" "}
              <strong className="font-semibold text-ink">
                {reviewerName(reviewToDelete)}
              </strong>{" "}
              sẽ bị xoá vĩnh viễn. Điểm đánh giá và trạng thái xác minh của WC
              sẽ được tính lại tự động.
            </p>
          ) : null
        }
        confirmLabel="Xoá đánh giá"
        cancelLabel="Huỷ"
        tone="danger"
        isPending={deletingReview}
        error={deleteReviewError}
        onConfirm={handleDeleteReview}
        onClose={() => {
          if (!deletingReview) {
            setReviewToDelete(null);
            setDeleteReviewError(null);
          }
        }}
      />
    </div>
  );
}
