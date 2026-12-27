"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import Skeleton from "@/components/Skeleton";
import StatusBadge, {
  ReportTypeBadge,
} from "@/components/StatusBadge";
import {
  IconCamera,
  IconChevronLeft,
  IconFlag,
  IconInbox,
  IconInfo,
  IconLock,
  IconMapPin,
  IconRefresh,
  IconStar,
  IconUser,
} from "@/components/icons";
import { ApiError, adminFetch, errorMessage } from "@/lib/client";
import {
  USER_ACTIVITY_LABELS,
  formatDateTime,
  formatNumber,
  photoStatusLabel,
  reportStatusLabel,
  shortId,
} from "@/lib/format";
import { photoUrl } from "@/lib/photos";
import { userDisplayName } from "@/lib/users";
import type {
  UserActivity,
  UserActivityKind,
  UserDetail,
} from "@/lib/types";

export default function UserDetailPage() {
  const { can } = useAuth();
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const canRead = can("users.read");

  const query = useQuery({
    queryKey: ["user", id],
    queryFn: () =>
      adminFetch<UserDetail>(`/api/admin/users/${encodeURIComponent(id)}`),
    enabled: canRead && Boolean(id),
  });

  if (!canRead) {
    return (
      <div>
        <Link href="/dashboard" className="btn btn-ghost btn-sm -ml-2 mb-3">
          <IconChevronLeft />
          Bảng điều khiển
        </Link>
        <PageHeader
          kicker="Hồ sơ người dùng"
          title="Người dùng"
          description="Xem thông tin tài khoản và hoạt động gần đây của người dùng."
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền xem người dùng"
          description="Vai trò của bạn không bao gồm quyền truy cập hồ sơ người dùng."
          action={
            <Link href="/dashboard" className="btn btn-secondary btn-sm">
              Về bảng điều khiển
            </Link>
          }
        />
      </div>
    );
  }

  if (query.isLoading) {
    return (
      <div>
        <Link href="/users" className="btn btn-ghost btn-sm -ml-2 mb-3">
          <IconChevronLeft />
          Danh sách người dùng
        </Link>
        <div className="space-y-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-64 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <UserDetailSkeleton />
      </div>
    );
  }

  if (query.isError) {
    const notFound =
      query.error instanceof ApiError && query.error.status === 404;
    return (
      <div>
        <Link href="/users" className="btn btn-ghost btn-sm -ml-2 mb-3">
          <IconChevronLeft />
          Danh sách người dùng
        </Link>
        <PageHeader
          kicker="Hồ sơ người dùng"
          title={notFound ? "Không tìm thấy người dùng" : "Không thể tải hồ sơ"}
          description={
            notFound
              ? "Tài khoản này không tồn tại hoặc đã bị xoá khỏi hệ thống."
              : "Không thể lấy thông tin tài khoản từ máy chủ."
          }
        />
        {notFound ? (
          <EmptyState
            className="mt-6"
            icon={<IconUser className="h-5 w-5" />}
            title="Không tìm thấy người dùng"
            description="Kiểm tra lại đường dẫn hoặc quay về danh sách để chọn tài khoản khác."
            action={
              <Link href="/users" className="btn btn-secondary btn-sm">
                Về danh sách người dùng
              </Link>
            }
          />
        ) : (
          <ErrorState
            className="mt-6"
            title="Không thể tải hồ sơ người dùng"
            message={errorMessage(
              query.error,
              "Không thể tải thông tin người dùng. Vui lòng thử lại.",
            )}
            onRetry={() => void query.refetch()}
          />
        )}
      </div>
    );
  }

  const user = query.data;
  if (!user) {
    return null;
  }
  const display = userDisplayName(user);
  const email = user.email.trim();
  const initial = (display.charAt(0) || "U").toUpperCase();
  const isRefreshing = query.isFetching && !query.isLoading;

  return (
    <div>
      <Link href="/users" className="btn btn-ghost btn-sm -ml-2 mb-3">
        <IconChevronLeft />
        Danh sách người dùng
      </Link>

      <PageHeader
        kicker="Hồ sơ người dùng"
        title={display}
        description={
          <span className="break-all">{email || "Chưa có email"}</span>
        }
        actions={
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <IconRefresh className={isRefreshing ? "animate-spin" : undefined} />
            {isRefreshing ? "Đang làm mới…" : "Làm mới"}
          </button>
        }
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <ProfileStat
          label="Đánh giá đã gửi"
          value={user.reviewCount}
          icon={<IconStar className="h-4 w-4" />}
        />
        <ProfileStat
          label="Ảnh đã tải lên"
          value={user.photoCount}
          icon={<IconCamera className="h-4 w-4" />}
        />
        <ProfileStat
          label="Báo cáo đã gửi"
          value={user.reportCount}
          icon={<IconFlag className="h-4 w-4" />}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <section className="panel h-fit">
          <div className="panel-heading">
            <div>
              <p className="page-kicker">Tài khoản</p>
              <h2 className="panel-title mt-1">Thông tin cá nhân</h2>
            </div>
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-muted text-brand-700"
              aria-hidden="true"
            >
              <IconUser className="h-4 w-4" />
            </span>
          </div>

          <div className="space-y-4 p-4">
            <div className="flex items-center gap-3">
              <span
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-100 font-display text-lg font-semibold text-brand-700"
                aria-hidden="true"
              >
                {initial}
              </span>
              <div className="min-w-0">
                <p className="font-display text-base leading-snug font-semibold break-words text-ink">
                  {display}
                </p>
                <p className="mt-0.5 text-xs break-all text-muted">
                  {email || "Chưa có email"}
                </p>
              </div>
            </div>

            <dl className="space-y-3 border-t border-line pt-3.5 text-xs">
              <div>
                <dt className="font-semibold text-muted">Mã người dùng</dt>
                <dd className="mono-code mt-1 text-[0.68rem] break-all text-ink-soft">
                  {user.id}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-muted">Ngày tham gia</dt>
                <dd className="mt-1 text-ink-soft">
                  {formatDateTime(user.createdAt)}
                </dd>
              </div>
            </dl>

            <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-muted/60 px-3 py-2.5 text-[0.7rem] leading-relaxed text-muted">
              <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Hồ sơ người dùng chỉ đọc. Không có thao tác chỉnh sửa hoặc xoá
                tài khoản từ trang quản trị.
              </span>
            </p>
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-heading">
            <div>
              <p className="page-kicker">Dòng thời gian</p>
              <h2 className="panel-title mt-1">Hoạt động gần đây</h2>
            </div>
            <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
              {formatNumber(user.recentActivity.length)} / 10
            </span>
          </div>

          {user.recentActivity.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<IconInbox className="h-5 w-5" />}
                title="Chưa có hoạt động"
                description="Người dùng này chưa gửi đánh giá, ảnh hay báo cáo nào."
              />
            </div>
          ) : (
            <ol className="divide-y divide-line">
              {user.recentActivity.map((activity) => (
                <ActivityRow
                  key={`${activity.kind}-${activity.id}`}
                  activity={activity}
                />
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function ProfileStat({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: ReactNode;
}) {
  return (
    <div className="panel flex items-center gap-3 p-4">
      <span
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-muted text-brand-700"
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[0.68rem] font-semibold tracking-wide text-muted uppercase">
          {label}
        </p>
        <p className="metric-value mt-0.5 text-2xl">{formatNumber(value)}</p>
      </div>
    </div>
  );
}

function ActivityKindIcon({ kind }: { kind: UserActivityKind }) {
  if (kind === "REVIEW") {
    return <IconStar className="h-4 w-4" />;
  }
  if (kind === "PHOTO") {
    return <IconCamera className="h-4 w-4" />;
  }
  return <IconFlag className="h-4 w-4" />;
}

function ActivityRow({ activity }: { activity: UserActivity }) {
  const toneClass =
    activity.kind === "REVIEW"
      ? "bg-amber-soft/60 text-[#8a5612]"
      : activity.kind === "PHOTO"
        ? "bg-brand-100 text-brand-700"
        : "bg-coral-soft/70 text-[#8f3524]";
  const thumbnail =
    activity.kind === "PHOTO" && activity.url
      ? photoUrl(activity.url, "thumb")
      : null;
  const toiletName =
    activity.toiletName?.trim() || `WC #${shortId(activity.toiletId, 8)}`;

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${toneClass}`}
          aria-hidden="true"
        >
          <ActivityKindIcon kind={activity.kind} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-ink">
              {USER_ACTIVITY_LABELS[activity.kind] ?? activity.kind}
            </p>
            {activity.kind === "REVIEW" && activity.rating !== null ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink">
                <IconStar className="h-3.5 w-3.5 text-amber" />
                {activity.rating.toFixed(1)}
              </span>
            ) : null}
            {activity.kind === "REPORT" && activity.type ? (
              <ReportTypeBadge type={activity.type} />
            ) : null}
            {activity.kind === "PHOTO" && activity.status ? (
              <StatusBadge
                tone={
                  activity.status === "ACTIVE"
                    ? "success"
                    : activity.status === "HIDDEN"
                      ? "warn"
                      : "danger"
                }
              >
                {photoStatusLabel(activity.status)}
              </StatusBadge>
            ) : null}
            {activity.kind === "REPORT" && activity.status ? (
              <StatusBadge
                tone={
                  activity.status === "OPEN"
                    ? "warn"
                    : activity.status === "RESOLVED"
                      ? "success"
                      : "neutral"
                }
              >
                {reportStatusLabel(activity.status)}
              </StatusBadge>
            ) : null}
            <span className="ml-auto font-mono text-[0.68rem] whitespace-nowrap text-muted">
              {formatDateTime(activity.createdAt)}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-start gap-3">
            {thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbnail}
                alt={`Ảnh của ${toiletName}`}
                className="h-16 w-16 shrink-0 rounded-lg border border-line object-cover"
                loading="lazy"
              />
            ) : null}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <IconMapPin
                  className="h-3.5 w-3.5 shrink-0 text-muted"
                  aria-hidden="true"
                />
                <Link
                  href={`/toilets/${activity.toiletId}`}
                  className="link-underline font-medium text-brand-700 hover:text-brand-800"
                >
                  {toiletName}
                </Link>
                {activity.kind === "REPORT" ? (
                  <Link
                    href={`/reports?toiletId=${encodeURIComponent(activity.toiletId)}`}
                    className="link-underline text-[0.7rem] text-muted hover:text-brand-700"
                  >
                    Xem báo cáo của WC
                  </Link>
                ) : null}
              </div>
              {activity.comment?.trim() ? (
                <p className="text-xs leading-relaxed break-words whitespace-pre-wrap text-ink-soft">
                  {activity.comment.trim()}
                </p>
              ) : null}
              {activity.kind === "PHOTO" && !activity.url ? (
                <p className="text-xs text-muted">
                  Ảnh không có đường dẫn hiển thị.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

function UserDetailSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Đang tải hồ sơ người dùng"
      className="mt-6"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="panel flex items-center gap-3 p-4">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="flex-1">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-6 w-12" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="panel space-y-3 p-4">
          <Skeleton className="h-5 w-32" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-12 w-12 shrink-0 rounded-2xl" />
            <div className="flex-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="mt-2 h-3 w-40" />
            </div>
          </div>
          <Skeleton className="h-24 w-full" />
        </div>
        <div className="panel space-y-3 p-4">
          <Skeleton className="h-5 w-40" />
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="rounded-xl border border-line p-3">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="mt-2 h-3 w-full" />
              <Skeleton className="mt-2 h-3 w-2/3" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
