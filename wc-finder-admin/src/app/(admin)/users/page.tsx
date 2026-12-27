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
import {
  IconChevronLeft,
  IconChevronRight,
  IconLock,
  IconRefresh,
  IconSearch,
  IconUsers,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import { formatDate, formatNumber, shortId } from "@/lib/format";
import {
  USER_PAGE_SIZE,
  buildUserSearchParams,
  userDisplayName,
} from "@/lib/users";
import type { PagedResult, UserListItem } from "@/lib/types";

export default function UsersPage() {
  const { can } = useAuth();
  const [queryDraft, setQueryDraft] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const canRead = can("users.read");
  const activeSearch = Boolean(q.trim());

  const queryString = buildUserSearchParams(q, {
    page,
    pageSize: USER_PAGE_SIZE,
  }).toString();
  const query = useQuery({
    queryKey: ["users", queryString],
    queryFn: () =>
      adminFetch<PagedResult<UserListItem>>(
        `/api/admin/users?${queryString}`,
      ),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });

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

  if (!canRead) {
    return (
      <div>
        <PageHeader
          kicker="WC Finder · Người dùng"
          title="Người dùng"
          description="Tra cứu tài khoản cộng đồng và xem nhanh mức độ đóng góp."
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền xem người dùng"
          description="Vai trò của bạn không bao gồm quyền truy cập danh sách tài khoản cộng đồng."
          action={
            <Link href="/dashboard" className="btn btn-secondary btn-sm">
              Về bảng điều khiển
            </Link>
          }
        />
      </div>
    );
  }

  const isRefreshing = query.isFetching && !query.isLoading;
  const data = query.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / USER_PAGE_SIZE));

  return (
    <div>
      <PageHeader
        kicker="WC Finder · Người dùng"
        title="Người dùng"
        description="Tra cứu tài khoản cộng đồng và xem nhanh mức độ đóng góp. Đây là màn hình chỉ đọc, không hỗ trợ chỉnh sửa hay xoá người dùng."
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

      <div className="sticky top-16 z-20 -mx-4 mt-5 bg-paper/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <form
          onSubmit={handleSearchSubmit}
          noValidate
          className="panel p-3"
          role="search"
          aria-label="Tìm kiếm người dùng"
        >
          <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="relative">
              <label htmlFor="user-search" className="sr-only">
                Tìm kiếm người dùng theo tên, email hoặc mã người dùng
              </label>
              <IconSearch
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="user-search"
                type="search"
                className="input pl-9"
                placeholder="Tên, email hoặc mã người dùng…"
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
            <h2 className="panel-title text-base">Danh sách người dùng</h2>
            {data ? (
              <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                {formatNumber(data.total)} người dùng
              </span>
            ) : null}
          </div>
          <span className="text-xs text-muted">Chỉ đọc</span>
        </div>

        {query.isLoading ? <UsersTableSkeleton /> : null}

        {query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải danh sách người dùng"
              message={errorMessage(
                query.error,
                "Không thể tải danh sách người dùng. Vui lòng thử lại.",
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
                  title="Không tìm thấy người dùng phù hợp"
                  description="Không có người dùng nào khớp từ khoá hiện tại. Thử tên, email hoặc mã người dùng khác."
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
                  icon={<IconUsers className="h-5 w-5" />}
                  title="Chưa có người dùng nào"
                  description="Tài khoản cộng đồng sẽ xuất hiện tại đây sau khi người dùng đăng ký trong ứng dụng."
                />
              )}
            </div>
          ) : (
            <>
              <div
                className={`table-scroll transition-opacity ${
                  query.isFetching && !query.isLoading ? "opacity-60" : ""
                }`}
                aria-busy={query.isFetching || undefined}
              >
                <table className="data-table min-w-[56rem]">
                  <thead>
                    <tr>
                      <th>Người dùng</th>
                      <th>Tham gia</th>
                      <th className="text-right">Đánh giá</th>
                      <th className="text-right">Ảnh</th>
                      <th className="text-right">Báo cáo</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((user) => {
                      const display = userDisplayName(user);
                      const email = user.email.trim();
                      const showEmail = Boolean(email) && email !== display;
                      const initial = (display.charAt(0) || "U").toUpperCase();
                      return (
                        <tr key={user.id}>
                          <td>
                            <div className="flex min-w-[14rem] max-w-[24rem] items-center gap-3">
                              <span
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-100 font-display text-sm font-semibold text-brand-700"
                                aria-hidden="true"
                              >
                                {initial}
                              </span>
                              <div className="min-w-0">
                                <Link
                                  href={`/users/${user.id}`}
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
                                  #{shortId(user.id, 8)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                              {formatDate(user.createdAt)}
                            </span>
                          </td>
                          <td className="text-right">
                            <span className="font-mono text-xs font-semibold text-ink-soft">
                              {formatNumber(user.reviewCount)}
                            </span>
                          </td>
                          <td className="text-right">
                            <span className="font-mono text-xs font-semibold text-ink-soft">
                              {formatNumber(user.photoCount)}
                            </span>
                          </td>
                          <td className="text-right">
                            <span className="font-mono text-xs font-semibold text-ink-soft">
                              {formatNumber(user.reportCount)}
                            </span>
                          </td>
                          <td className="text-right">
                            <Link
                              href={`/users/${user.id}`}
                              className="btn btn-secondary btn-sm"
                              aria-label={`Xem hồ sơ ${display}`}
                            >
                              Hồ sơ
                              <IconChevronRight />
                            </Link>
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
                  / {formatNumber(total)} người dùng · Trang {page}/{totalPages}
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
    </div>
  );
}

function UsersTableSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Đang tải danh sách người dùng">
      <div className="table-scroll">
        <table className="data-table min-w-[56rem]">
          <thead>
            <tr>
              <th>Người dùng</th>
              <th>Tham gia</th>
              <th className="text-right">Đánh giá</th>
              <th className="text-right">Ảnh</th>
              <th className="text-right">Báo cáo</th>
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
                  <Skeleton className="h-3 w-20" />
                </td>
                <td>
                  <div className="flex justify-end">
                    <Skeleton className="h-3 w-8" />
                  </div>
                </td>
                <td>
                  <div className="flex justify-end">
                    <Skeleton className="h-3 w-8" />
                  </div>
                </td>
                <td>
                  <div className="flex justify-end">
                    <Skeleton className="h-3 w-8" />
                  </div>
                </td>
                <td>
                  <div className="flex justify-end">
                    <Skeleton className="h-8 w-20 rounded-lg" />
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
