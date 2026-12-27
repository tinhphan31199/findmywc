"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import Skeleton from "@/components/Skeleton";
import StatusBadge from "@/components/StatusBadge";
import type { BadgeTone } from "@/components/StatusBadge";
import {
  IconChevronLeft,
  IconChevronRight,
  IconExternal,
  IconFilter,
  IconFlag,
  IconLock,
  IconMap,
  IconMapPin,
  IconRefresh,
  IconScroll,
  IconSearch,
  IconShield,
  IconStar,
  IconUpload,
  IconUser,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import { formatDateTime, formatNumber, shortId } from "@/lib/format";
import {
  AUDIT_ACTION_SUGGESTIONS,
  AUDIT_ENTITY_OPTIONS,
  AUDIT_PAGE_SIZE,
  EMPTY_AUDIT_FILTERS,
  auditActionTone,
  auditEntityHref,
  auditEntityLabel,
  auditNote,
  buildAuditSearchParams,
  formatAuditMetadata,
  hasActiveAuditFilters,
  validateAuditAdminUserId,
} from "@/lib/audit";
import type { AuditFilterValues } from "@/lib/audit";
import type { AuditLog, PagedResult } from "@/lib/types";

const HEADER_KICKER = "WC Finder · Kiểm toán";
const HEADER_TITLE = "Nhật ký kiểm toán";
const HEADER_DESCRIPTION =
  "Theo dõi toàn bộ thao tác thêm, sửa, xoá, đăng nhập và nhập dữ liệu của quản trị viên trên hệ thống.";

const ACTION_TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-surface-muted text-ink-soft",
  success: "bg-moss-soft/70 text-[#365c42]",
  warn: "bg-amber-soft/60 text-[#8a5612]",
  danger: "bg-coral-soft/70 text-[#8f3524]",
  info: "bg-brand-100 text-brand-700",
};

function AuditEntityIcon({ entityType }: { entityType: string }) {
  const className = "h-4 w-4";
  switch (entityType.trim().toLowerCase()) {
    case "toilet":
      return <IconMapPin className={className} />;
    case "report":
      return <IconFlag className={className} />;
    case "review":
      return <IconStar className={className} />;
    case "admin":
      return <IconShield className={className} />;
    case "province":
    case "ward":
      return <IconMap className={className} />;
    case "import":
      return <IconUpload className={className} />;
    default:
      return <IconScroll className={className} />;
  }
}

function AuditListSkeleton() {
  return (
    <div
      className="space-y-4 p-4 sm:p-5"
      role="status"
      aria-label="Đang tải nhật ký kiểm toán"
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-start gap-3">
          <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-5 w-28 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function AuditRow({ log }: { log: AuditLog }) {
  const tone: BadgeTone = auditActionTone(log.action);
  const note = auditNote(log.metadata);
  const entityHref = auditEntityHref(log.entityType, log.entityId);
  const entityId = log.entityId?.trim() ?? "";
  const summary = log.summary?.trim();
  const actionLabel = log.action.trim() || "—";
  const metadataText = formatAuditMetadata(log.metadata);
  const hasMetadata = log.metadata !== null && log.metadata !== undefined;
  const adminLabel =
    log.adminEmail?.trim() ||
    (log.adminUserId ? `#${shortId(log.adminUserId, 8)}` : "Hệ thống");

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${ACTION_TONE_CLASSES[tone]}`}
        >
          <AuditEntityIcon entityType={log.entityType} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={tone}>
              <span className="font-mono text-[0.66rem]">{actionLabel}</span>
            </StatusBadge>
            <StatusBadge tone="neutral">
              {auditEntityLabel(log.entityType)}
            </StatusBadge>
            {entityId ? (
              entityHref ? (
                <Link
                  href={entityHref}
                  className="link-underline inline-flex items-center gap-1 font-mono text-[0.68rem] font-semibold text-brand-700 hover:text-brand-800"
                  title="Mở đối tượng"
                >
                  #{shortId(entityId, 8)}
                  <IconExternal className="h-3 w-3" />
                </Link>
              ) : (
                <span className="mono-code text-[0.68rem] text-muted">
                  #{shortId(entityId, 8)}
                </span>
              )
            ) : null}
            <span className="ml-auto whitespace-nowrap text-[0.68rem] font-medium text-muted">
              {formatDateTime(log.createdAt)}
            </span>
          </div>

          <p className="mt-2 text-sm leading-relaxed text-ink">
            {summary || (
              <span className="text-muted">Không có tóm tắt.</span>
            )}
          </p>

          {note ? (
            <p className="mt-2 rounded-lg border border-line bg-surface-muted/50 px-3 py-2 text-xs leading-relaxed text-ink-soft">
              <span className="font-semibold text-ink">Ghi chú:</span> {note}
            </p>
          ) : null}

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.68rem] text-muted">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <IconUser className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{adminLabel}</span>
            </span>
            {log.ip?.trim() ? (
              <span className="mono-code text-[0.66rem]">
                IP {log.ip.trim()}
              </span>
            ) : null}
            <span className="mono-code text-[0.66rem]">#{log.id}</span>
          </div>

          <details className="group mt-3 rounded-xl border border-line bg-surface-muted/35">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[0.68rem] font-semibold text-ink-soft transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
              <IconChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
              <span>Metadata</span>
              <span className="font-normal text-muted">
                {hasMetadata ? "JSON chi tiết" : "trống"}
              </span>
            </summary>
            <div className="space-y-2 border-t border-line px-3 py-3">
              {log.userAgent?.trim() ? (
                <p className="text-[0.68rem] leading-relaxed break-all text-muted">
                  <span className="font-semibold text-ink-soft">
                    User agent:
                  </span>{" "}
                  {log.userAgent.trim()}
                </p>
              ) : null}
              <pre className="max-h-64 overflow-auto font-mono text-[0.68rem] leading-relaxed break-words whitespace-pre-wrap text-ink-soft">
                {metadataText}
              </pre>
            </div>
          </details>
        </div>
      </div>
    </li>
  );
}

export default function AuditPage() {
  const { can } = useAuth();
  const canRead = can("audit.read");

  const [draft, setDraft] = useState<AuditFilterValues>(() => ({
    ...EMPTY_AUDIT_FILTERS,
  }));
  const [filters, setFilters] = useState<AuditFilterValues>(() => ({
    ...EMPTY_AUDIT_FILTERS,
  }));
  const [adminIdError, setAdminIdError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const queryString = buildAuditSearchParams(filters, {
    page,
    pageSize: AUDIT_PAGE_SIZE,
  }).toString();

  const query = useQuery({
    queryKey: ["audit", queryString],
    queryFn: () =>
      adminFetch<PagedResult<AuditLog>>(
        `/api/admin/audit-logs?${queryString}`,
      ),
    enabled: canRead,
    placeholderData: keepPreviousData,
  });

  const data = query.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const hasAppliedFilters = hasActiveAuditFilters(filters);
  const hasDraftFilters = hasActiveAuditFilters(draft);
  const isRefreshing = query.isFetching && !query.isLoading;

  function updateDraft<K extends keyof AuditFilterValues>(
    key: K,
    value: AuditFilterValues[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    if (adminIdError) {
      setAdminIdError(null);
    }
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const adminError = validateAuditAdminUserId(draft.adminUserId);
    if (adminError) {
      setAdminIdError(adminError);
      return;
    }
    setAdminIdError(null);
    setFilters({
      q: draft.q.trim(),
      action: draft.action.trim(),
      entityType: draft.entityType.trim(),
      entityId: draft.entityId.trim(),
      adminUserId: draft.adminUserId.trim(),
    });
    setPage(1);
  }

  function handleResetFilters() {
    setDraft({ ...EMPTY_AUDIT_FILTERS });
    setFilters({ ...EMPTY_AUDIT_FILTERS });
    setAdminIdError(null);
    setPage(1);
  }

  function goToPage(next: number) {
    const clamped = Math.min(Math.max(1, next), totalPages);
    setPage(clamped);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (!canRead) {
    return (
      <div className="pb-8">
        <PageHeader
          kicker={HEADER_KICKER}
          title={HEADER_TITLE}
          description={HEADER_DESCRIPTION}
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền xem nhật ký kiểm toán"
          description="Tài khoản của bạn không được phép truy cập lịch sử thao tác của quản trị viên."
          action={
            <Link href="/dashboard" className="btn btn-secondary">
              Về tổng quan
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="pb-8">
      <PageHeader
        kicker={HEADER_KICKER}
        title={HEADER_TITLE}
        description={HEADER_DESCRIPTION}
        actions={
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void query.refetch()}
            disabled={isRefreshing || query.isLoading}
          >
            <IconRefresh className={isRefreshing ? "animate-spin" : undefined} />
            Làm mới
          </button>
        }
      />

      <div className="mt-5 lg:sticky lg:top-16 lg:z-20 lg:-mx-8 lg:bg-paper/90 lg:px-8 lg:py-3 lg:backdrop-blur-md">
        <form
          onSubmit={handleFilterSubmit}
          role="search"
          aria-label="Bộ lọc nhật ký kiểm toán"
          className="panel p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <div className="sm:col-span-2 xl:col-span-1">
              <label htmlFor="audit-q" className="label">
                Từ khoá
              </label>
              <input
                id="audit-q"
                type="search"
                className="input"
                placeholder="Tóm tắt, email admin, hành động…"
                value={draft.q}
                onChange={(event) => updateDraft("q", event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="audit-action" className="label">
                Hành động
              </label>
              <input
                id="audit-action"
                type="text"
                className="input font-mono text-xs"
                placeholder="toilet.update"
                list="audit-action-suggestions"
                value={draft.action}
                onChange={(event) =>
                  updateDraft("action", event.target.value)
                }
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div>
              <label htmlFor="audit-entity-type" className="label">
                Đối tượng
              </label>
              <select
                id="audit-entity-type"
                className="select"
                value={draft.entityType}
                onChange={(event) =>
                  updateDraft("entityType", event.target.value)
                }
              >
                <option value="">Tất cả đối tượng</option>
                {AUDIT_ENTITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="audit-entity-id" className="label">
                Mã đối tượng
              </label>
              <input
                id="audit-entity-id"
                type="text"
                className="input font-mono text-xs"
                placeholder="UUID hoặc mã đối tượng"
                value={draft.entityId}
                onChange={(event) =>
                  updateDraft("entityId", event.target.value)
                }
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div>
              <label htmlFor="audit-admin-user-id" className="label">
                Mã quản trị viên
              </label>
              <input
                id="audit-admin-user-id"
                type="text"
                className="input font-mono text-xs"
                placeholder="UUID quản trị viên"
                value={draft.adminUserId}
                onChange={(event) =>
                  updateDraft("adminUserId", event.target.value)
                }
                autoComplete="off"
                spellCheck={false}
                aria-invalid={adminIdError ? true : undefined}
                aria-describedby={
                  adminIdError ? "audit-admin-user-id-error" : undefined
                }
              />
              {adminIdError ? (
                <p
                  id="audit-admin-user-id-error"
                  role="alert"
                  className="field-error"
                >
                  {adminIdError}
                </p>
              ) : null}
            </div>
          </div>

          <datalist id="audit-action-suggestions">
            {AUDIT_ACTION_SUGGESTIONS.map((action) => (
              <option key={action} value={action} />
            ))}
          </datalist>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p className="text-xs text-muted">
              Lọc theo từ khoá, hành động chính xác, đối tượng hoặc UUID quản
              trị viên.
            </p>
            <div className="flex flex-wrap gap-2">
              {hasDraftFilters || hasAppliedFilters ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleResetFilters}
                  disabled={query.isLoading}
                >
                  <IconRefresh />
                  Xoá bộ lọc
                </button>
              ) : null}
              <button type="submit" className="btn btn-secondary btn-sm">
                <IconFilter />
                Lọc nhật ký
              </button>
            </div>
          </div>
        </form>
      </div>

      <section className="panel mt-4 overflow-hidden">
        <div className="panel-heading">
          <div>
            <p className="page-kicker">Kiểm toán hệ thống</p>
            <h2 className="panel-title mt-0.5">Dòng nhật ký</h2>
          </div>
          {data ? (
            <span className="text-[0.68rem] text-muted">
              {formatNumber(total)} bản ghi · Chỉ đọc
            </span>
          ) : null}
        </div>

        {query.isLoading ? (
          <AuditListSkeleton />
        ) : query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải nhật ký kiểm toán"
              message={errorMessage(
                query.error,
                "Kiểm tra kết nối và thử lại.",
              )}
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : data ? (
          data.items.length === 0 ? (
            <div className="p-4">
              {hasAppliedFilters ? (
                <EmptyState
                  icon={<IconSearch className="h-5 w-5" />}
                  title="Không tìm thấy bản ghi phù hợp"
                  description="Không có hoạt động nào khớp bộ lọc hiện tại. Thử nới lỏng điều kiện hoặc xoá bộ lọc."
                  action={
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleResetFilters}
                    >
                      <IconRefresh />
                      Xoá bộ lọc
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<IconScroll className="h-5 w-5" />}
                  title="Chưa có hoạt động kiểm toán"
                  description="Các thao tác thêm, sửa, xoá, đăng nhập và nhập dữ liệu của quản trị viên sẽ được ghi lại tại đây."
                />
              )}
            </div>
          ) : (
            <>
              <ol
                className={`divide-y divide-line transition-opacity ${
                  query.isFetching ? "opacity-60" : ""
                }`}
                aria-busy={query.isFetching || undefined}
              >
                {data.items.map((log) => (
                  <AuditRow key={log.id} log={log} />
                ))}
              </ol>

              <div className="flex flex-col gap-3 border-t border-line px-4 py-3 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
                <p>
                  Hiển thị{" "}
                  <span className="font-semibold text-ink-soft">
                    {data.items.length}
                  </span>{" "}
                  / {formatNumber(total)} bản ghi · Trang {page}/{totalPages}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1 || query.isFetching}
                  >
                    <IconChevronLeft />
                    Trang trước
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= totalPages || query.isFetching}
                  >
                    Trang sau
                    <IconChevronRight />
                  </button>
                </div>
              </div>
            </>
          )
        ) : null}
      </section>
    </div>
  );
}
