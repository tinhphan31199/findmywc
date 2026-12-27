"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AdminCreateDialog,
  AdminEditDialog,
  AdminResetPasswordDialog,
} from "@/components/AdminDialogs";
import { useAuth } from "@/components/AuthProvider";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import Skeleton from "@/components/Skeleton";
import { RoleBadge, default as StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import {
  IconEdit,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShield,
} from "@/components/icons";
import {
  ROLE_DESCRIPTIONS,
  adminToEditFormValues,
  buildAdminCreatePayload,
  buildAdminSearchParams,
  buildAdminUpdatePayload,
} from "@/lib/admins";
import type {
  AdminCreateFormValues,
  AdminEditFormValues,
  AdminResetPasswordFormValues,
} from "@/lib/admins";
import { adminFetch, errorMessage } from "@/lib/client";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import type { AdminListItem } from "@/lib/types";

type DialogState =
  | { kind: "create" }
  | { kind: "edit"; admin: AdminListItem }
  | { kind: "reset"; admin: AdminListItem }
  | null;

const HEADER_KICKER = "WC Finder · Quản trị hệ thống";
const HEADER_TITLE = "Tài khoản quản trị";
const HEADER_DESCRIPTION =
  "Quản lý quản trị viên, vai trò vận hành và trạng thái đăng nhập vào bảng điều khiển.";

function adminInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function AdminListSkeleton() {
  return (
    <div
      className="space-y-3 p-4"
      role="status"
      aria-label="Đang tải danh sách quản trị viên"
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-xl border border-line/70 p-3"
        >
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="mt-2 h-3 w-3/5" />
          </div>
          <Skeleton className="hidden h-6 w-24 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

export default function AdminsPage() {
  const { admin, applyAdmin, can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = can("admins.manage");

  const [searchDraft, setSearchDraft] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [pending, setPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const searchParams = buildAdminSearchParams(searchQ).toString();
  const query = useQuery({
    queryKey: ["admins", searchParams],
    queryFn: () =>
      adminFetch<AdminListItem[]>(
        `/api/admin/admins${searchParams ? `?${searchParams}` : ""}`,
      ),
    enabled: canManage,
  });

  const admins = query.data ?? [];
  const activeCount = admins.filter((item) => item.isActive).length;
  const isRefreshing = query.isFetching && !query.isLoading;

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchQ(searchDraft);
  }

  function resetSearch() {
    setSearchDraft("");
    setSearchQ("");
  }

  function openDialog(next: Exclude<DialogState, null>) {
    setDialogError(null);
    setDialog(next);
  }

  function closeDialog() {
    if (pending) {
      return;
    }
    setDialog(null);
    setDialogError(null);
  }

  async function invalidateAdminQueries() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admins"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  async function handleCreate(values: AdminCreateFormValues) {
    if (!dialog || dialog.kind !== "create") {
      return;
    }
    setPending(true);
    setDialogError(null);
    try {
      const created = await adminFetch<AdminListItem>("/api/admin/admins", {
        method: "POST",
        body: buildAdminCreatePayload(values),
      });
      await invalidateAdminQueries();
      setDialog(null);
      toast(`Đã tạo tài khoản ${created.email}.`, "success");
    } catch (cause) {
      setDialogError(
        errorMessage(cause, "Không thể tạo tài khoản quản trị."),
      );
    } finally {
      setPending(false);
    }
  }

  async function handleEdit(values: AdminEditFormValues) {
    if (!dialog || dialog.kind !== "edit") {
      return;
    }
    const target = dialog.admin;
    const payload = buildAdminUpdatePayload(
      adminToEditFormValues(target),
      values,
    );
    if (!payload) {
      setDialog(null);
      return;
    }
    setPending(true);
    setDialogError(null);
    try {
      const updated = await adminFetch<AdminListItem>(
        `/api/admin/admins/${encodeURIComponent(target.id)}`,
        { method: "PATCH", body: payload },
      );
      if (admin && updated.id === admin.id) {
        applyAdmin({
          ...admin,
          email: updated.email,
          name: updated.name,
          role: updated.role,
          isActive: updated.isActive,
        });
      }
      await invalidateAdminQueries();
      setDialog(null);
      toast(`Đã cập nhật tài khoản ${updated.email}.`, "success");
    } catch (cause) {
      setDialogError(
        errorMessage(cause, "Không thể cập nhật tài khoản quản trị."),
      );
    } finally {
      setPending(false);
    }
  }

  async function handleResetPassword(values: AdminResetPasswordFormValues) {
    if (!dialog || dialog.kind !== "reset") {
      return;
    }
    const target = dialog.admin;
    setPending(true);
    setDialogError(null);
    try {
      await adminFetch<void>(
        `/api/admin/admins/${encodeURIComponent(target.id)}/reset-password`,
        {
          method: "POST",
          body: { newPassword: values.password },
        },
      );
      await invalidateAdminQueries();
      setDialog(null);
      toast(`Đã đặt lại mật khẩu cho ${target.email}.`, "success");
    } catch (cause) {
      setDialogError(
        errorMessage(cause, "Không thể đặt lại mật khẩu."),
      );
    } finally {
      setPending(false);
    }
  }

  if (!canManage) {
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
          title="Không có quyền quản lý quản trị viên"
          description="Chỉ Quản trị tối cao mới có thể xem, tạo và phân quyền tài khoản quản trị."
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
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void query.refetch()}
              disabled={isRefreshing || query.isLoading}
            >
              <IconRefresh className={isRefreshing ? "animate-spin" : undefined} />
              Làm mới
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openDialog({ kind: "create" })}
            >
              <IconPlus />
              Thêm quản trị viên
            </button>
          </>
        }
      />

      <form
        onSubmit={handleSearchSubmit}
        role="search"
        aria-label="Tìm quản trị viên"
        className="sticky top-16 z-20 -mx-4 mt-5 flex flex-col gap-2 bg-paper/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:flex-row sm:items-center sm:px-6 lg:-mx-8 lg:px-8"
      >
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
            <IconSearch className="h-4 w-4" />
          </span>
          <input
            type="search"
            className="input pl-9"
            placeholder="Tìm theo tên hoặc email quản trị viên…"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            aria-label="Tìm theo tên hoặc email quản trị viên"
          />
        </div>
        {searchQ ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm shrink-0"
            onClick={resetSearch}
          >
            Xoá tìm kiếm
          </button>
        ) : null}
        <button type="submit" className="btn btn-secondary btn-sm shrink-0">
          <IconSearch />
          Tìm kiếm
        </button>
      </form>

      <section className="panel mt-4 overflow-hidden">
        <div className="panel-heading">
          <div>
            <p className="page-kicker">Phân quyền vận hành</p>
            <h2 className="panel-title mt-0.5">Danh sách tài khoản</h2>
          </div>
          {query.data ? (
            <div className="flex flex-wrap items-center justify-end gap-2 text-[0.68rem] text-muted">
              <span>{formatNumber(admins.length)} tài khoản</span>
              <span className="h-1 w-1 rounded-full bg-line-strong" />
              <span>{formatNumber(activeCount)} đang hoạt động</span>
            </div>
          ) : null}
        </div>

        {query.isLoading ? (
          <AdminListSkeleton />
        ) : query.isError ? (
          <div className="p-4">
            <ErrorState
              title="Không thể tải danh sách quản trị viên"
              message={errorMessage(
                query.error,
                "Kiểm tra kết nối và thử lại.",
              )}
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : admins.length === 0 ? (
          <div className="p-4">
            {searchQ ? (
              <EmptyState
                icon={<IconSearch className="h-5 w-5" />}
                title="Không tìm thấy quản trị viên"
                description="Không có tài khoản nào khớp từ khoá tìm kiếm hiện tại."
                action={
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={resetSearch}
                  >
                    Xoá tìm kiếm
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={<IconShield className="h-5 w-5" />}
                title="Chưa có tài khoản quản trị"
                description="Thêm quản trị viên đầu tiên và gán vai trò phù hợp để bắt đầu vận hành."
                action={
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => openDialog({ kind: "create" })}
                  >
                    <IconPlus />
                    Thêm quản trị viên
                  </button>
                }
              />
            )}
          </div>
        ) : (
          <div
            className={`table-scroll transition-opacity ${
              isRefreshing ? "opacity-60" : ""
            }`}
            aria-busy={isRefreshing || undefined}
          >
            <table className="data-table min-w-[66rem]">
              <thead>
                <tr>
                  <th>Quản trị viên</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Đăng nhập gần nhất</th>
                  <th>Ngày tạo</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((item) => {
                  const isSelf = admin?.id === item.id;
                  return (
                    <tr
                      key={item.id}
                      className={isSelf ? "bg-brand-100/25" : undefined}
                    >
                      <td>
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 font-display text-xs font-semibold text-brand-800"
                            aria-hidden="true"
                          >
                            {adminInitials(item.name, item.email)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-semibold text-ink">
                                {item.name}
                              </p>
                              {isSelf ? (
                                <span className="chip chip-info">Bạn</span>
                              ) : null}
                            </div>
                            <p className="mt-0.5 break-all text-xs text-muted">
                              {item.email}
                            </p>
                            <p className="mt-0.5 text-[0.64rem] text-muted">
                              ID:{" "}
                              <span className="mono-code">
                                {item.id}
                              </span>
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <RoleBadge role={item.role} />
                        <p className="mt-1 max-w-[17rem] text-[0.68rem] leading-relaxed text-muted">
                          {ROLE_DESCRIPTIONS[item.role]}
                        </p>
                      </td>
                      <td>
                        <StatusBadge
                          tone={item.isActive ? "success" : "danger"}
                        >
                          {item.isActive ? "Đang hoạt động" : "Đã vô hiệu hoá"}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap text-xs text-ink-soft">
                        {item.lastLoginAt ? (
                          formatDateTime(item.lastLoginAt)
                        ) : (
                          <span className="text-muted">Chưa đăng nhập</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs text-ink-soft">
                        {formatDate(item.createdAt)}
                      </td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              openDialog({ kind: "edit", admin: item })
                            }
                            aria-label={`Sửa tài khoản ${item.email}`}
                          >
                            <IconEdit />
                            Sửa
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              openDialog({ kind: "reset", admin: item })
                            }
                            aria-label={`Đặt lại mật khẩu cho ${item.email}`}
                          >
                            <IconLock />
                            Đặt lại mật khẩu
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dialog?.kind === "create" ? (
        <AdminCreateDialog
          pending={pending}
          error={dialogError}
          onClearError={() => setDialogError(null)}
          onSubmit={handleCreate}
          onClose={closeDialog}
        />
      ) : null}

      {dialog?.kind === "edit" ? (
        <AdminEditDialog
          key={dialog.admin.id}
          admin={dialog.admin}
          isSelf={admin?.id === dialog.admin.id}
          pending={pending}
          error={dialogError}
          onClearError={() => setDialogError(null)}
          onSubmit={handleEdit}
          onClose={closeDialog}
        />
      ) : null}

      {dialog?.kind === "reset" ? (
        <AdminResetPasswordDialog
          key={dialog.admin.id}
          admin={dialog.admin}
          isSelf={admin?.id === dialog.admin.id}
          pending={pending}
          error={dialogError}
          onClearError={() => setDialogError(null)}
          onSubmit={handleResetPassword}
          onClose={closeDialog}
        />
      ) : null}
    </div>
  );
}
