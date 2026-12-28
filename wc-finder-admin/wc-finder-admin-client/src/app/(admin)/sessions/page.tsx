"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import Skeleton from "@/components/Skeleton";
import StatusBadge from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import {
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconLock,
  IconLogout,
  IconRefresh,
  IconSearch,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import { formatDateTime, formatNumber, shortId } from "@/lib/format";
import {
  SESSION_PAGE_SIZE,
  buildSessionSearchParams,
  sessionDeviceLabel,
  sessionPlatformLabel,
  sessionPresenceLabel,
  sessionUserDisplayName,
} from "@/lib/sessions";
import type {
  PagedResult,
  RevokeAllSessionsResult,
  UserSession,
} from "@/lib/types";

type DialogState =
  | { kind: "single"; session: UserSession }
  | { kind: "all" }
  | null;

export default function SessionsPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [queryDraft, setQueryDraft] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [pending, setPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const canManage = can("sessions.manage");
  const activeSearch = Boolean(q.trim());

  const queryString = buildSessionSearchParams(q, {
    page,
    pageSize: SESSION_PAGE_SIZE,
  }).toString();
  const query = useQuery({
    queryKey: ["sessions", queryString],
    queryFn: () =>
      adminFetch<PagedResult<UserSession>>(
        `/api/admin/sessions?${queryString}`,
      ),
    placeholderData: keepPreviousData,
    enabled: canManage,
    refetchInterval: 30_000,
  });

  const data = query.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / SESSION_PAGE_SIZE));

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQ(queryDraft);
    setPage(1);
  }

  function handleResetSearch() {
    setQueryDraft("");
    setQ("");
    setPage(1);
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }

  async function handleRefresh() {
    if (refreshing) {
      return;
    }
    setRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  function openRevoke(session: UserSession) {
    setDialogError(null);
    setDialog({ kind: "single", session });
  }

  function openRevokeAll() {
    setDialogError(null);
    setDialog({ kind: "all" });
  }

  function closeDialog() {
    if (pending) {
      return;
    }
    setDialog(null);
    setDialogError(null);
  }

  async function invalidateSessionQueries() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sessions"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  async function handleConfirm() {
    if (!dialog) {
      return;
    }
    setPending(true);
    setDialogError(null);
    try {
      if (dialog.kind === "single") {
        const target = dialog.session;
        await adminFetch<void>(
          `/api/admin/sessions/${encodeURIComponent(target.id)}/revoke`,
          { method: "POST" },
        );
        await invalidateSessionQueries();
        setDialog(null);
        toast(
          `Đã tắt phiên đăng nhập của ${sessionUserDisplayName(target)}.`,
          "success",
        );
      } else {
        const result = await adminFetch<RevokeAllSessionsResult>(
          "/api/admin/sessions/revoke-all",
          { method: "POST" },
        );
        await invalidateSessionQueries();
        setDialog(null);
        toast(
          `Đã đá ${formatNumber(result.revokedSessions)} phiên của ${formatNumber(result.affectedUsers)} người dùng.`,
          "success",
        );
      }
    } catch (cause) {
      setDialogError(
        errorMessage(
          cause,
          dialog.kind === "single"
            ? "Không thể tắt phiên đăng nhập. Vui lòng thử lại."
            : "Không thể đá tất cả phiên đăng nhập. Vui lòng thử lại.",
        ),
      );
    } finally {
      setPending(false);
    }
  }

  if (!canManage) {
    return (
      <div>
        <PageHeader
          kicker="WC Finder · Phiên đăng nhập"
          title="Phiên đăng nhập"
          description="Theo dõi tài khoản đang đăng nhập trên ứng dụng di động và chấm dứt phiên khi cần thiết."
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền quản lý phiên đăng nhập"
          description="Vai trò của bạn không bao gồm quyền xem và chấm dứt phiên đăng nhập của người dùng."
          action={
            <Link href="/dashboard" className="btn btn-secondary btn-sm">
              Về bảng điều khiển
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        kicker="WC Finder · Phiên đăng nhập"
        title="Phiên đăng nhập"
        description="Theo dõi tài khoản đang đăng nhập trên ứng dụng di động, trạng thái trong app hay đã thoát app và chấm dứt phiên khi cần thiết. Danh sách tự động làm mới mỗi 30 giây."
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleRefresh()}
              disabled={refreshing || query.isLoading}
            >
              <IconRefresh className={refreshing ? "animate-spin" : undefined} />
              {refreshing ? "Đang làm mới…" : "Làm mới"}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={openRevokeAll}
              disabled={!data || total === 0 || pending}
            >
              <IconLogout />
              Đá tất cả
            </button>
          </>
        }
      />

      <div className="sticky top-16 z-20 -mx-4 mt-5 bg-paper/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <form
          onSubmit={handleSearchSubmit}
          noValidate
          className="panel p-3"
          role="search"
          aria-label="Tìm kiếm phiên đăng nhập"
        >
          <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="relative">
              <label htmlFor="session-search" className="sr-only">
                Tìm kiếm phiên theo email, tên, thiết bị, IP hoặc mã người dùng
              </label>
              <IconSearch
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="session-search"
                type="search"
                className="input pl-9"
                placeholder="Email, tên, thiết bị, IP hoặc mã người dùng…"
                value={queryDraft}
                onChange={(event) => {
                  const next = event.target.value;
                  setQueryDraft(next);
                  if (!next.trim() && q) {
                    setQ("");
                    setPage(1);
                  }
                }}
                autoComplete="off"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="btn btn-secondary btn-sm flex-1 sm:flex-none"
              >
                <IconSearch />
                Tìm
              </button>
              {activeSearch ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm flex-1 sm:flex-none"
                  onClick={handleResetSearch}
                >
                  Xoá tìm kiếm
                </button>
              ) : null}
            </div>
          </div>
        </form>
      </div>

      <section className="panel mt-3 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="panel-title text-base">Tài khoản đang đăng nhập</h2>
            {data ? (
              <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                {formatNumber(data.total)} phiên
              </span>
            ) : null}
          </div>
          <span className="text-xs text-muted">Tự động làm mới · 30 giây</span>
        </div>

        {query.isLoading ? <SessionsTableSkeleton /> : null}

        {query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải danh sách phiên đăng nhập"
              message={errorMessage(
                query.error,
                "Không thể tải danh sách phiên đăng nhập. Vui lòng thử lại.",
              )}
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : null}

        {data && !query.isError ? (
          data.items.length === 0 ? (
            <div className="p-4">
              {activeSearch ? (
                <EmptyState
                  icon={<IconSearch className="h-5 w-5" />}
                  title="Không tìm thấy phiên đăng nhập phù hợp"
                  description="Không có phiên nào khớp từ khoá hiện tại. Thử email, tên, thiết bị hoặc địa chỉ IP khác."
                  action={
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleResetSearch}
                    >
                      <IconRefresh />
                      Xoá tìm kiếm
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<IconClock className="h-5 w-5" />}
                  title="Chưa có phiên đăng nhập nào"
                  description="Khi người dùng đăng nhập trên ứng dụng di động, phiên của họ sẽ xuất hiện tại đây."
                  action={
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleRefresh()}
                      disabled={refreshing}
                    >
                      <IconRefresh />
                      Làm mới
                    </button>
                  }
                />
              )}
            </div>
          ) : (
            <>
              <div
                className={`table-scroll transition-opacity ${
                  refreshing ? "opacity-60" : ""
                }`}
                aria-busy={refreshing || undefined}
              >
                <table className="data-table min-w-[78rem]">
                  <thead>
                    <tr>
                      <th>Người dùng</th>
                      <th>Trạng thái</th>
                      <th>Thiết bị</th>
                      <th>IP</th>
                      <th>Bắt đầu</th>
                      <th>Hoạt động gần nhất</th>
                      <th>Hết hạn</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((session) => {
                      const display = sessionUserDisplayName(session);
                      const email = session.email.trim();
                      const showEmail = Boolean(email) && email !== display;
                      const initial = (display.charAt(0) || "U").toUpperCase();
                      const device = sessionDeviceLabel(session);
                      const platform = sessionPlatformLabel(session.platform);
                      const appVersion = session.appVersion?.trim();
                      const deviceId = session.deviceId?.trim();
                      const ip = session.ip?.trim();
                      const userAgent = session.userAgent?.trim();
                      return (
                        <tr key={session.id}>
                          <td>
                            <div className="flex min-w-[14rem] max-w-[22rem] items-center gap-3">
                              <span
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-100 font-display text-sm font-semibold text-brand-700"
                                aria-hidden="true"
                              >
                                {initial}
                              </span>
                              <div className="min-w-0">
                                <Link
                                  href={`/users/${encodeURIComponent(session.userId)}`}
                                  className="link-underline font-display text-[0.98rem] leading-snug font-semibold text-ink hover:text-brand-700"
                                >
                                  {display}
                                </Link>
                                {showEmail ? (
                                  <p
                                    className="mt-0.5 line-clamp-1 text-xs text-muted"
                                    title={email}
                                  >
                                    {email}
                                  </p>
                                ) : null}
                                <p className="mono-code mt-1 text-[0.64rem] text-muted">
                                  #{shortId(session.userId, 8)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              title={
                                session.inApp
                                  ? "Người dùng đang mở ứng dụng"
                                  : "Người dùng đã thoát hoặc chuyển ứng dụng ra nền"
                              }
                            >
                              <StatusBadge
                                tone={session.inApp ? "success" : "neutral"}
                                className="whitespace-nowrap"
                              >
                                {sessionPresenceLabel(session.inApp)}
                              </StatusBadge>
                            </span>
                          </td>
                          <td>
                            <div className="min-w-[15rem] max-w-[19rem]">
                              <p className="text-xs font-semibold text-ink-soft">
                                {device}
                              </p>
                              <p className="mt-0.5 text-[0.68rem] text-muted">
                                {platform}
                                {appVersion ? ` · v${appVersion}` : ""}
                              </p>
                              {deviceId ? (
                                <p
                                  className="mono-code mt-0.5 line-clamp-1 text-[0.64rem] text-muted"
                                  title={deviceId}
                                >
                                  ID thiết bị: {deviceId}
                                </p>
                              ) : null}
                              {userAgent ? (
                                <p
                                  className="mt-0.5 line-clamp-1 text-[0.64rem] text-muted"
                                  title={userAgent}
                                >
                                  {userAgent}
                                </p>
                              ) : null}
                            </div>
                          </td>
                          <td>
                            <span className="mono-code text-[0.7rem] whitespace-nowrap text-ink-soft">
                              {ip || "—"}
                            </span>
                          </td>
                          <td>
                            <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                              {formatDateTime(session.createdAt)}
                            </span>
                          </td>
                          <td>
                            <span className="font-mono text-[0.7rem] whitespace-nowrap font-semibold text-ink-soft">
                              {formatDateTime(session.lastSeenAt)}
                            </span>
                          </td>
                          <td>
                            <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                              {formatDateTime(session.expiresAt)}
                            </span>
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => openRevoke(session)}
                              aria-label={`Tắt phiên đăng nhập của ${display}`}
                            >
                              <IconLogout />
                              Tắt phiên
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted">
                  Hiển thị{" "}
                  <span className="font-semibold text-ink-soft">
                    {formatNumber(data.items.length)}
                  </span>{" "}
                  / {formatNumber(total)} phiên · Trang {page}/{totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => goToPage(Math.max(1, page - 1))}
                    disabled={page <= 1 || query.isFetching}
                  >
                    <IconChevronLeft />
                    Trang trước
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => goToPage(Math.min(totalPages, page + 1))}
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

      <ConfirmDialog
        open={dialog !== null}
        title={
          dialog?.kind === "single"
            ? "Tắt phiên đăng nhập"
            : "Đá tất cả phiên đăng nhập"
        }
        description={
          dialog?.kind === "single" ? (
            <>
              Phiên của{" "}
              <strong className="font-semibold text-ink">
                {sessionUserDisplayName(dialog.session)}
              </strong>{" "}
              trên{" "}
              <strong className="font-semibold text-ink">
                {sessionDeviceLabel(dialog.session)}
              </strong>{" "}
              sẽ bị chấm dứt ngay. Người dùng sẽ phải đăng nhập lại trên thiết bị
              này.
            </>
          ) : (
            <>
              Toàn bộ phiên đang hoạt động của tất cả người dùng sẽ bị chấm dứt
              ngay lập tức. Người dùng sẽ thấy thông báo hết phiên và phải đăng
              nhập lại. Không thể hoàn tác.
            </>
          )
        }
        confirmLabel={dialog?.kind === "single" ? "Tắt phiên" : "Đá tất cả"}
        cancelLabel="Hủy"
        tone="danger"
        isPending={pending}
        error={dialogError}
        onConfirm={handleConfirm}
        onClose={closeDialog}
      />
    </div>
  );
}

function SessionsTableSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Đang tải danh sách phiên đăng nhập"
    >
      <div className="table-scroll">
        <table className="data-table min-w-[78rem]">
          <thead>
            <tr>
              <th>Người dùng</th>
              <th>Trạng thái</th>
              <th>Thiết bị</th>
              <th>IP</th>
              <th>Bắt đầu</th>
              <th>Hoạt động gần nhất</th>
              <th>Hết hạn</th>
              <th className="text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }).map((_, index) => (
              <tr key={index}>
                <td>
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />
                    <div>
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="mt-2 h-3 w-24" />
                    </div>
                  </div>
                </td>
                <td>
                  <Skeleton className="h-5 w-24 rounded-full" />
                </td>
                <td>
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="mt-2 h-3 w-24" />
                </td>
                <td>
                  <Skeleton className="h-3 w-20" />
                </td>
                <td>
                  <Skeleton className="h-3 w-24" />
                </td>
                <td>
                  <Skeleton className="h-3 w-24" />
                </td>
                <td>
                  <Skeleton className="h-3 w-24" />
                </td>
                <td>
                  <div className="flex justify-end">
                    <Skeleton className="h-8 w-24 rounded-lg" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
