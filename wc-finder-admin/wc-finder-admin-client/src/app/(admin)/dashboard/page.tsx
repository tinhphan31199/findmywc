"use client";

import type { ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import Skeleton from "@/components/Skeleton";
import StatusBadge, {
  ReportTypeBadge,
  ToiletStatusBadge,
  VerificationStatusBadge,
} from "@/components/StatusBadge";
import {
  IconArrowRight,
  IconClock,
  IconFlag,
  IconMap,
  IconMapPin,
  IconPlus,
  IconRefresh,
  IconScroll,
  IconShield,
  IconSwap,
  IconUsers,
  type IconProps,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import {
  formatCoordinate,
  formatDateTime,
  formatNumber,
  shortId,
  toiletTypeLabel,
} from "@/lib/format";
import type { DashboardResponse } from "@/lib/types";
import type { Permission } from "@/lib/permissions";

type StatTone = "teal" | "moss" | "amber";

interface QuickAction {
  href: string;
  title: string;
  description: string;
  icon: ComponentType<IconProps>;
}

const TONE_STYLES: Record<StatTone, { bar: string; icon: string }> = {
  teal: { bar: "bg-brand-600", icon: "bg-brand-100 text-brand-700" },
  moss: { bar: "bg-moss", icon: "bg-moss-soft text-[#2f6540]" },
  amber: { bar: "bg-amber", icon: "bg-amber-soft text-[#8a5612]" },
};

export default function DashboardPage() {
  const { can } = useAuth();
  const dashboardQuery = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => adminFetch<DashboardResponse>("/api/admin/dashboard"),
  });

  const isRefreshing = dashboardQuery.isFetching && !dashboardQuery.isLoading;

  return (
    <div>
      <PageHeader
        kicker="Bảng điều hành"
        title="Tổng quan vận hành"
        description="Theo dõi tình trạng dữ liệu WC Finder và ưu tiên xử lý những báo cáo cộng đồng đang chờ."
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void dashboardQuery.refetch()}
              disabled={dashboardQuery.isFetching}
            >
              <IconRefresh className={isRefreshing ? "animate-spin" : undefined} />
              {isRefreshing ? "Đang làm mới…" : "Làm mới"}
            </button>
            {can("toilets.write") ? (
              <Link href="/toilets/new" className="btn btn-primary btn-sm">
                <IconPlus />
                Thêm WC mới
              </Link>
            ) : null}
          </>
        }
      />

      {dashboardQuery.isLoading ? <DashboardSkeleton /> : null}

      {dashboardQuery.isError ? (
        <ErrorState
          className="mt-6"
          title="Không thể tải bảng điều hành"
          message={errorMessage(
            dashboardQuery.error,
            "Không thể tải số liệu tổng quan. Vui lòng thử lại.",
          )}
          onRetry={() => void dashboardQuery.refetch()}
        />
      ) : null}

      {dashboardQuery.data ? (
        <DashboardContent data={dashboardQuery.data} can={can} />
      ) : null}
    </div>
  );
}

function DashboardContent({
  data,
  can,
}: {
  data: DashboardResponse;
  can: (permission: Permission) => boolean;
}) {
  const { stats, recentOpenReports, recentToilets } = data;

  const statCards: {
    label: string;
    value: number;
    note: string;
    icon: ComponentType<IconProps>;
    tone: StatTone;
  }[] = [
    {
      label: "Tổng điểm WC",
      value: stats.totalToilets,
      note: "Toàn bộ địa điểm đã ghi nhận trên bản đồ.",
      icon: IconMap,
      tone: "teal",
    },
    {
      label: "Đang hoạt động",
      value: stats.activeToilets,
      note: `Trong tổng số ${formatNumber(stats.totalToilets)} điểm.`,
      icon: IconMapPin,
      tone: "moss",
    },
    {
      label: "Báo cáo chờ xử lý",
      value: stats.openReports,
      note:
        stats.openReports > 0
          ? `Cần xem xét trên tổng ${formatNumber(stats.totalReports)} báo cáo.`
          : "Không còn báo cáo nào đang chờ xử lý.",
      icon: IconFlag,
      tone: stats.openReports > 0 ? "amber" : "teal",
    },
    {
      label: "Người dùng",
      value: stats.totalUsers,
      note: "Thành viên cộng đồng đã đăng ký.",
      icon: IconUsers,
      tone: "teal",
    },
  ];

  const secondaryStats = [
    { label: "Đã xác minh", value: stats.verifiedToilets },
    { label: "Đang ẩn", value: stats.hiddenToilets },
    { label: "Ảnh hoạt động", value: stats.activePhotos },
    { label: "Đánh giá", value: stats.totalReviews },
  ];

  const quickActions: QuickAction[] = [];
  if (can("toilets.write")) {
    quickActions.push({
      href: "/toilets/new",
      title: "Thêm WC mới",
      description: "Bổ sung một địa điểm mới vào bản đồ.",
      icon: IconPlus,
    });
  } else if (can("toilets.read")) {
    quickActions.push({
      href: "/toilets",
      title: "Tra cứu WC",
      description: "Tìm kiếm và xem chi tiết các điểm WC.",
      icon: IconMapPin,
    });
  }
  if (can("reports.read")) {
    quickActions.push({
      href: "/reports",
      title: "Hàng đợi báo cáo",
      description:
        stats.openReports > 0
          ? `${formatNumber(stats.openReports)} báo cáo đang chờ xử lý.`
          : "Hiện không còn báo cáo nào chờ xử lý.",
      icon: IconFlag,
    });
  }
  if (can("provinces.read")) {
    quickActions.push({
      href: "/provinces",
      title: "Tỉnh / phường xã",
      description: can("provinces.write")
        ? "Cập nhật đơn vị hành chính và dữ liệu nền."
        : "Xem danh mục tỉnh thành và phường xã.",
      icon: IconMap,
    });
  }
  if (can("import.run") || can("export.run")) {
    quickActions.push({
      href: "/import-export",
      title: "Dữ liệu & tìm kiếm",
      description: can("import.run")
        ? "Nhập/xuất CSV hoặc đồng bộ OpenSearch."
        : "Xuất dữ liệu WC theo bộ lọc.",
      icon: IconSwap,
    });
  }
  if (can("audit.read")) {
    quickActions.push({
      href: "/audit",
      title: "Nhật ký thao tác",
      description: "Tra cứu lịch sử thay đổi của đội ngũ quản trị.",
      icon: IconScroll,
    });
  }
  if (can("admins.manage")) {
    quickActions.push({
      href: "/admins",
      title: "Quản trị viên",
      description: "Quản lý tài khoản và phân quyền nội bộ.",
      icon: IconShield,
    });
  }

  return (
    <div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const tone = TONE_STYLES[card.tone];
          const Icon = card.icon;
          return (
            <div key={card.label} className="panel relative overflow-hidden p-5">
              <span
                className={`absolute inset-x-0 top-0 h-[3px] ${tone.bar}`}
                aria-hidden="true"
              />
              <div className="flex items-start justify-between gap-3">
                <p className="font-mono text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
                  {card.label}
                </p>
                <span
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.icon}`}
                  aria-hidden="true"
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="metric-value mt-4 text-3xl leading-none font-semibold text-ink">
                {formatNumber(card.value)}
              </p>
              <p className="mt-2.5 text-xs leading-relaxed text-muted">{card.note}</p>
            </div>
          );
        })}
      </div>

      <div className="panel mt-4 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">
        {secondaryStats.map((item) => (
          <div key={item.label} className="bg-surface px-4 py-3.5 sm:px-5">
            <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">
              {item.label}
            </p>
            <p className="metric-value mt-1.5 text-xl font-semibold text-ink">
              {formatNumber(item.value)}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <section className="panel min-w-0 overflow-hidden">
          <div className="panel-heading flex-wrap">
            <div>
              <h2 className="panel-title">Ưu tiên xử lý</h2>
              <p className="mt-0.5 text-xs text-muted">
                Báo cáo cộng đồng đang chờ xử lý
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={stats.openReports > 0 ? "warn" : "neutral"}>
                {formatNumber(stats.openReports)} chờ xử lý
              </StatusBadge>
              {can("reports.read") ? (
                <Link href="/reports" className="btn btn-secondary btn-sm">
                  Mở hàng đợi
                  <IconArrowRight />
                </Link>
              ) : null}
            </div>
          </div>

          {recentOpenReports.length === 0 ? (
            <EmptyState
              className="m-5 border-0 bg-surface-muted/40"
              icon={<IconFlag className="h-5 w-5" />}
              title="Không có báo cáo chờ xử lý"
              description="Mọi báo cáo mới từ cộng đồng đã được xử lý."
            />
          ) : (
            <ul className="divide-y divide-line">
              {recentOpenReports.map((report) => (
                <li key={report.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <ReportTypeBadge type={report.type} />
                    <span className="font-mono text-[0.66rem] text-muted">
                      #{shortId(report.id, 6)}
                    </span>
                    <span className="ml-auto inline-flex items-center gap-1 text-[0.7rem] text-muted">
                      <IconClock className="h-3 w-3" />
                      {formatDateTime(report.createdAt)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {can("toilets.read") ? (
                        <Link
                          href={`/toilets/${report.toiletId}`}
                          className="block truncate font-display text-[0.98rem] font-semibold text-ink hover:text-brand-700"
                        >
                          {report.toiletName?.trim() || "WC chưa đặt tên"}
                        </Link>
                      ) : (
                        <p className="truncate font-display text-[0.98rem] font-semibold text-ink">
                          {report.toiletName?.trim() || "WC chưa đặt tên"}
                        </p>
                      )}
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {report.toiletAddress?.trim() || "Chưa có địa chỉ"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] font-medium text-ink-soft">
                      {report.userName?.trim() ||
                        `Người dùng #${shortId(report.userId, 6)}`}
                    </span>
                  </div>
                  {report.comment?.trim() ? (
                    <p className="mt-2 rounded-lg bg-surface-muted/70 px-3 py-2 text-[0.82rem] leading-relaxed text-ink-soft">
                      “{report.comment.trim()}”
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel min-w-0 overflow-hidden">
          <div className="panel-heading flex-wrap">
            <div>
              <h2 className="panel-title">WC cập nhật gần đây</h2>
              <p className="mt-0.5 text-xs text-muted">Thay đổi mới nhất trên bản đồ</p>
            </div>
            {can("toilets.read") ? (
              <Link href="/toilets" className="btn btn-ghost btn-sm">
                Tất cả WC
                <IconArrowRight />
              </Link>
            ) : null}
          </div>

          {recentToilets.length === 0 ? (
            <EmptyState
              className="m-5 border-0 bg-surface-muted/40"
              icon={<IconMapPin className="h-5 w-5" />}
              title="Chưa có điểm WC nào"
              description="Thêm địa điểm đầu tiên để bắt đầu xây dựng dữ liệu bản đồ."
              action={
                can("toilets.write") ? (
                  <Link href="/toilets/new" className="btn btn-primary btn-sm">
                    <IconPlus />
                    Thêm WC mới
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <ul className="divide-y divide-line">
              {recentToilets.map((toilet) => (
                <li key={toilet.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {can("toilets.read") ? (
                        <Link
                          href={`/toilets/${toilet.id}`}
                          className="block truncate font-display text-[0.96rem] font-semibold text-ink hover:text-brand-700"
                        >
                          {toilet.name?.trim() || "WC chưa đặt tên"}
                        </Link>
                      ) : (
                        <p className="truncate font-display text-[0.96rem] font-semibold text-ink">
                          {toilet.name?.trim() || "WC chưa đặt tên"}
                        </p>
                      )}
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {toilet.address?.trim() ||
                          `${formatCoordinate(toilet.latitude)}, ${formatCoordinate(toilet.longitude)}`}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <ToiletStatusBadge status={toilet.status} />
                        <VerificationStatusBadge status={toilet.verificationStatus} />
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-[0.66rem] text-muted">
                        {formatDateTime(toilet.updatedAt)}
                      </p>
                      <p className="mt-1.5 text-[0.68rem] text-muted">
                        {toilet.toiletType
                          ? toiletTypeLabel(toilet.toiletType)
                          : "Chưa phân loại"}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {quickActions.length > 0 ? (
        <section className="mt-7">
          <div className="mb-3">
            <h2 className="font-display text-lg font-semibold text-ink">
              Thao tác nhanh
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Đi thẳng tới những việc thường dùng trong ca trực.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="group panel flex items-start gap-3.5 p-4 transition hover:border-brand-600/50 hover:shadow-float"
                >
                  <span
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-700 transition-colors group-hover:bg-brand-900 group-hover:text-white"
                    aria-hidden="true"
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-[0.98rem] font-semibold text-ink">
                        {action.title}
                      </span>
                      <IconArrowRight className="h-3.5 w-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700" />
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted">
                      {action.description}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Đang tải bảng điều hành" className="mt-6">
      <span className="sr-only">Đang tải dữ liệu bảng điều hành…</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {["a", "b", "c", "d"].map((key) => (
          <div key={key} className="panel p-5">
            <div className="flex items-start justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-8 rounded-lg" />
            </div>
            <Skeleton className="mt-5 h-9 w-20" />
            <Skeleton className="mt-3 h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="panel mt-4 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">
        {["a", "b", "c", "d"].map((key) => (
          <div key={key} className="bg-surface px-5 py-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-2.5 h-6 w-14" />
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="panel overflow-hidden">
          <div className="panel-heading">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-8 w-24" />
          </div>
          <div className="space-y-5 p-5">
            {["a", "b", "c"].map((key) => (
              <div key={key}>
                <Skeleton className="h-4 w-24" />
                <Skeleton className="mt-2 h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-1/2" />
              </div>
            ))}
          </div>
        </div>
        <div className="panel overflow-hidden">
          <div className="panel-heading">
            <Skeleton className="h-5 w-36" />
          </div>
          <div className="space-y-5 p-5">
            {["a", "b", "c"].map((key) => (
              <div key={key}>
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-1/2" />
                <Skeleton className="mt-2 h-5 w-32" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
