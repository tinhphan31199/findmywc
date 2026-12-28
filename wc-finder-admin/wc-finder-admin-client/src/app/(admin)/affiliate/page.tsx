"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import AffiliateCategoryFormDialog from "@/components/AffiliateCategoryFormDialog";
import AffiliateExcelImportDialog from "@/components/AffiliateExcelImportDialog";
import AffiliateProductFormDialog from "@/components/AffiliateProductFormDialog";
import AffiliateProviderFormDialog from "@/components/AffiliateProviderFormDialog";
import AffiliateStatsPanel from "@/components/AffiliateStatsPanel";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import Skeleton from "@/components/Skeleton";
import StatusBadge from "@/components/StatusBadge";
import type { BadgeTone } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import {
  IconBag,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconEdit,
  IconExternal,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconUpload,
} from "@/components/icons";
import {
  AFFILIATE_PAGE_SIZE,
  AFFILIATE_STATUS_OPTIONS,
  AFFILIATE_VISIBILITY_LABELS,
  EMPTY_AFFILIATE_PRODUCT_FILTERS,
  affiliateCategoryArtworkUrl,
  affiliateCategoryFormToPayload,
  affiliateProductArtworkUrl,
  affiliateProductFormToPayload,
  affiliateProviderFormToPayload,
  affiliateStatusLabel,
  affiliateVisibility,
  buildAffiliateProductSearchParams,
  campaignWindowLabel,
  discountPercent,
  formatPriceVnd,
  formatRatePercent,
  hasActiveAffiliateProductFilters,
} from "@/lib/affiliate";
import type {
  AffiliateCategoryFormValues,
  AffiliateProductFilterValues,
  AffiliateProductFormValues,
  AffiliateProviderFormValues,
  AffiliateVisibility,
} from "@/lib/affiliate";
import {
  AFFILIATE_IMPORT_TEMPLATE_FILENAME,
  AFFILIATE_IMPORT_TEMPLATE_PATH,
} from "@/lib/affiliate-import";
import { adminDownload, adminFetch, errorMessage } from "@/lib/client";
import { formatDateTime, formatNumber, shortId } from "@/lib/format";
import type {
  AffiliateCategory,
  AffiliateProductAdmin,
  AffiliateProvider,
  AffiliateStats,
  ImportResult,
  PagedResult,
} from "@/lib/types";

type AffiliateTab = "products" | "categories" | "providers";

const TAB_OPTIONS: readonly { id: AffiliateTab; label: string }[] = [
  { id: "products", label: "Sản phẩm" },
  { id: "categories", label: "Danh mục" },
  { id: "providers", label: "Nhà cung cấp" },
];

const VISIBILITY_TONE: Record<AffiliateVisibility, BadgeTone> = {
  visible: "success",
  hidden: "warn",
  scheduled: "info",
  expired: "danger",
};

type ProductDialogState =
  | { kind: "product"; mode: "create" }
  | { kind: "product"; mode: "edit"; product: AffiliateProductAdmin };

type CategoryDialogState =
  | { kind: "category"; mode: "create" }
  | { kind: "category"; mode: "edit"; category: AffiliateCategory };

type ProviderDialogState =
  | { kind: "provider"; mode: "create" }
  | { kind: "provider"; mode: "edit"; provider: AffiliateProvider };

type DialogState =
  | ProductDialogState
  | CategoryDialogState
  | ProviderDialogState
  | null;

type DeleteTarget =
  | { kind: "product"; product: AffiliateProductAdmin }
  | { kind: "category"; category: AffiliateCategory }
  | { kind: "provider"; provider: AffiliateProvider };

const HEADER_KICKER = "Góc tiện ích · Điều hành";
const HEADER_TITLE = "Góc tiện ích";
const HEADER_DESCRIPTION =
  "Quản lý sản phẩm tiếp thị liên kết, bộ sưu tập và nhà cung cấp cho màn hình Góc tiện ích trên app Flushy.";

function ProductThumbnail({
  product,
  category,
}: {
  product: AffiliateProductAdmin;
  category: AffiliateCategory | null;
}) {
  const url = affiliateProductArtworkUrl(product, category);
  return (
    <span className="relative inline-flex h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-muted">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
      />
    </span>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2 p-4" aria-busy="true">
      {[0, 1, 2, 3, 4].map((item) => (
        <div
          key={item}
          className="flex items-center gap-3 rounded-xl border border-line/70 bg-surface px-3 py-3"
        >
          <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
          <Skeleton className="hidden h-8 w-16 rounded-lg md:block" />
        </div>
      ))}
    </div>
  );
}

export default function AffiliatePage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const canRead = can("affiliate.read");
  const canWrite = can("affiliate.write");
  const canDelete = can("affiliate.delete");

  const [tab, setTab] = useState<AffiliateTab>("products");
  const [statsDays, setStatsDays] = useState(30);
  const [filters, setFilters] = useState<AffiliateProductFilterValues>(
    EMPTY_AFFILIATE_PRODUCT_FILTERS,
  );
  const [queryDraft, setQueryDraft] = useState("");
  const [page, setPage] = useState(1);

  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogPending, setDialogPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [excelImportOpen, setExcelImportOpen] = useState(false);
  const [templatePending, setTemplatePending] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const statsQuery = useQuery({
    queryKey: ["affiliate", "stats", statsDays],
    queryFn: () =>
      adminFetch<AffiliateStats>(
        `/api/admin/affiliate/stats?days=${statsDays}`,
      ),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });

  const categoriesQuery = useQuery({
    queryKey: ["affiliate", "categories"],
    queryFn: () =>
      adminFetch<{ items: AffiliateCategory[] }>(
        "/api/admin/affiliate/categories",
      ),
    enabled: canRead,
  });

  const providersQuery = useQuery({
    queryKey: ["affiliate", "providers"],
    queryFn: () =>
      adminFetch<{ items: AffiliateProvider[] }>(
        "/api/admin/affiliate/providers",
      ),
    enabled: canRead,
  });

  const searchParams = buildAffiliateProductSearchParams(filters, {
    page,
    pageSize: AFFILIATE_PAGE_SIZE,
  });
  const queryString = searchParams.toString();
  const productsQuery = useQuery({
    queryKey: ["affiliate", "products", queryString],
    queryFn: () =>
      adminFetch<PagedResult<AffiliateProductAdmin>>(
        `/api/admin/affiliate/products?${queryString}`,
      ),
    placeholderData: keepPreviousData,
    enabled: canRead,
  });

  const categories = categoriesQuery.data?.items ?? [];
  const providers = providersQuery.data?.items ?? [];
  const categoryById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const activeFilters = hasActiveAffiliateProductFilters(filters);

  const activeQuery =
    tab === "products"
      ? productsQuery
      : tab === "categories"
        ? categoriesQuery
        : providersQuery;
  const isRefreshing = activeQuery.isFetching && !activeQuery.isLoading;

  function applyFilter<K extends keyof AffiliateProductFilterValues>(
    key: K,
    value: AffiliateProductFilterValues[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters((current) => ({ ...current, q: queryDraft }));
    setPage(1);
  }

  function handleResetFilters() {
    setQueryDraft("");
    setFilters(EMPTY_AFFILIATE_PRODUCT_FILTERS);
    setPage(1);
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }

  function handleOpenTopProduct(name: string) {
    setTab("products");
    setQueryDraft(name);
    setFilters({ ...EMPTY_AFFILIATE_PRODUCT_FILTERS, q: name });
    setPage(1);
    if (typeof document !== "undefined") {
      document
        .getElementById("affiliate-tabs")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function openCreateDialog() {
    setDialogError(null);
    if (tab === "products") {
      setDialog({ kind: "product", mode: "create" });
    } else if (tab === "categories") {
      setDialog({ kind: "category", mode: "create" });
    } else {
      setDialog({ kind: "provider", mode: "create" });
    }
  }

  function openEditProduct(product: AffiliateProductAdmin) {
    setDialogError(null);
    setDialog({ kind: "product", mode: "edit", product });
  }

  function openEditCategory(category: AffiliateCategory) {
    setDialogError(null);
    setDialog({ kind: "category", mode: "edit", category });
  }

  function openEditProvider(provider: AffiliateProvider) {
    setDialogError(null);
    setDialog({ kind: "provider", mode: "edit", provider });
  }

  function closeDialog() {
    if (dialogPending) {
      return;
    }
    setDialog(null);
    setDialogError(null);
  }

  function openDeleteTarget(target: DeleteTarget) {
    setDeleteError(null);
    setDeleteTarget(target);
  }

  function closeDeleteDialog() {
    if (deletePending) {
      return;
    }
    setDeleteTarget(null);
    setDeleteError(null);
  }

  function handleRefresh() {
    if (tab === "products") {
      void productsQuery.refetch();
    } else if (tab === "categories") {
      void categoriesQuery.refetch();
    } else {
      void providersQuery.refetch();
    }
    void statsQuery.refetch();
  }

  async function invalidateAffiliateQueries() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["affiliate"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  }

  async function handleDownloadTemplate() {
    if (templatePending) {
      return;
    }
    setTemplatePending(true);
    try {
      const filename = await adminDownload(
        AFFILIATE_IMPORT_TEMPLATE_PATH,
        AFFILIATE_IMPORT_TEMPLATE_FILENAME,
      );
      toast(`Đã xuất mẫu Excel ${filename}.`, "success");
    } catch (cause) {
      toast(
        errorMessage(cause, "Không thể xuất mẫu Excel. Vui lòng thử lại."),
        "error",
      );
    } finally {
      setTemplatePending(false);
    }
  }

  function handleExcelImported(result: ImportResult) {
    setExcelImportOpen(false);
    void invalidateAffiliateQueries();
    if (result.creates > 0 && page !== 1) {
      setPage(1);
    }
    toast(
      `Đã nhập Excel: tạo ${formatNumber(result.creates)}, cập nhật ${formatNumber(result.updates)} sản phẩm.`,
      "success",
    );
  }

  async function handleProductSubmit(
    active: ProductDialogState,
    values: AffiliateProductFormValues,
  ) {
    const payload = affiliateProductFormToPayload(values);
    setDialogPending(true);
    setDialogError(null);
    try {
      if (active.mode === "create") {
        const created = await adminFetch<AffiliateProductAdmin>(
          "/api/admin/affiliate/products",
          { method: "POST", body: payload },
        );
        await invalidateAffiliateQueries();
        setDialog(null);
        if (page !== 1) {
          setPage(1);
        }
        toast(`Đã thêm sản phẩm ${created.name}.`, "success");
      } else {
        const updated = await adminFetch<AffiliateProductAdmin>(
          `/api/admin/affiliate/products/${active.product.id}`,
          { method: "PUT", body: payload },
        );
        await invalidateAffiliateQueries();
        setDialog(null);
        toast(`Đã cập nhật sản phẩm ${updated.name}.`, "success");
      }
    } catch (cause) {
      setDialogError(
        errorMessage(
          cause,
          "Không thể lưu sản phẩm. Vui lòng kiểm tra lại thông tin.",
        ),
      );
    } finally {
      setDialogPending(false);
    }
  }

  async function handleCategorySubmit(
    active: CategoryDialogState,
    values: AffiliateCategoryFormValues,
  ) {
    const payload = affiliateCategoryFormToPayload(values);
    setDialogPending(true);
    setDialogError(null);
    try {
      if (active.mode === "create") {
        const created = await adminFetch<AffiliateCategory>(
          "/api/admin/affiliate/categories",
          { method: "POST", body: payload },
        );
        await invalidateAffiliateQueries();
        setDialog(null);
        toast(`Đã thêm danh mục ${created.name}.`, "success");
      } else {
        const updated = await adminFetch<AffiliateCategory>(
          `/api/admin/affiliate/categories/${active.category.id}`,
          { method: "PUT", body: payload },
        );
        await invalidateAffiliateQueries();
        setDialog(null);
        toast(`Đã cập nhật danh mục ${updated.name}.`, "success");
      }
    } catch (cause) {
      setDialogError(
        errorMessage(
          cause,
          "Không thể lưu danh mục. Vui lòng kiểm tra lại thông tin.",
        ),
      );
    } finally {
      setDialogPending(false);
    }
  }

  async function handleProviderSubmit(
    active: ProviderDialogState,
    values: AffiliateProviderFormValues,
  ) {
    const payload = affiliateProviderFormToPayload(values);
    setDialogPending(true);
    setDialogError(null);
    try {
      if (active.mode === "create") {
        const created = await adminFetch<AffiliateProvider>(
          "/api/admin/affiliate/providers",
          { method: "POST", body: payload },
        );
        await invalidateAffiliateQueries();
        setDialog(null);
        toast(`Đã thêm nhà cung cấp ${created.name}.`, "success");
      } else {
        const updated = await adminFetch<AffiliateProvider>(
          `/api/admin/affiliate/providers/${active.provider.id}`,
          { method: "PUT", body: payload },
        );
        await invalidateAffiliateQueries();
        setDialog(null);
        toast(`Đã cập nhật nhà cung cấp ${updated.name}.`, "success");
      }
    } catch (cause) {
      setDialogError(
        errorMessage(
          cause,
          "Không thể lưu nhà cung cấp. Vui lòng kiểm tra lại thông tin.",
        ),
      );
    } finally {
      setDialogPending(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) {
      return;
    }
    const target = deleteTarget;
    const currentItemCount = productsQuery.data?.items.length ?? 0;
    setDeletePending(true);
    setDeleteError(null);
    try {
      if (target.kind === "product") {
        await adminFetch<void>(
          `/api/admin/affiliate/products/${target.product.id}`,
          { method: "DELETE" },
        );
      } else if (target.kind === "category") {
        await adminFetch<void>(
          `/api/admin/affiliate/categories/${target.category.id}`,
          { method: "DELETE" },
        );
      } else {
        await adminFetch<void>(
          `/api/admin/affiliate/providers/${target.provider.id}`,
          { method: "DELETE" },
        );
      }
      await invalidateAffiliateQueries();
      if (
        target.kind === "product" &&
        page > 1 &&
        currentItemCount <= 1
      ) {
        setPage(page - 1);
      }
      setDeleteTarget(null);
      if (target.kind === "product") {
        toast(`Đã xoá sản phẩm ${target.product.name}.`, "success");
      } else if (target.kind === "category") {
        toast(`Đã xoá danh mục ${target.category.name}.`, "success");
      } else {
        toast(`Đã xoá nhà cung cấp ${target.provider.name}.`, "success");
      }
    } catch (cause) {
      setDeleteError(
        errorMessage(cause, "Không thể xoá dữ liệu. Vui lòng thử lại."),
      );
    } finally {
      setDeletePending(false);
    }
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
          title="Không có quyền xem Góc tiện ích"
          description="Tài khoản của bạn không được phép truy cập quản lý tiếp thị liên kết."
          action={
            <Link href="/dashboard" className="btn btn-secondary">
              Về tổng quan
            </Link>
          }
        />
      </div>
    );
  }

  const data = productsQuery.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / AFFILIATE_PAGE_SIZE));
  const createLabel =
    tab === "products"
      ? "Thêm sản phẩm"
      : tab === "categories"
        ? "Thêm danh mục"
        : "Thêm nhà cung cấp";

  const productsNeedSetup =
    tab === "products" &&
    !categoriesQuery.isLoading &&
    !providersQuery.isLoading &&
    (categories.length === 0 || providers.length === 0);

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
              onClick={handleRefresh}
              disabled={activeQuery.isFetching}
            >
              <IconRefresh
                className={isRefreshing ? "animate-spin" : undefined}
              />
              {isRefreshing ? "Đang làm mới…" : "Làm mới"}
            </button>
            {canWrite ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openCreateDialog}
              >
                <IconPlus />
                {createLabel}
              </button>
            ) : null}
          </>
        }
      />

      <AffiliateStatsPanel
        stats={statsQuery.data}
        isLoading={statsQuery.isLoading}
        isFetching={statsQuery.isFetching}
        error={statsQuery.error}
        days={statsDays}
        onDaysChange={setStatsDays}
        onRetry={() => void statsQuery.refetch()}
        onOpenProduct={handleOpenTopProduct}
      />

      <div
        id="affiliate-tabs"
        className="mt-6 flex flex-wrap items-center justify-between gap-3 scroll-mt-20"
      >
        <div
          className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1 shadow-card"
          role="tablist"
          aria-label="Khu vực quản lý Góc tiện ích"
        >
          {TAB_OPTIONS.map((option) => {
            const selected = tab === option.id;
            const count =
              option.id === "products"
                ? (productsQuery.data?.total ?? null)
                : option.id === "categories"
                  ? categoriesQuery.data
                    ? categories.length
                    : null
                  : providersQuery.data
                    ? providers.length
                    : null;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  selected
                    ? "bg-brand-700 text-white shadow-card"
                    : "text-ink-soft hover:bg-paper"
                }`}
                onClick={() => setTab(option.id)}
              >
                {option.label}
                {count !== null ? (
                  <span
                    className={`mono-code rounded-md px-1.5 py-0.5 text-[0.62rem] ${
                      selected
                        ? "bg-white/20 text-white"
                        : "bg-surface-muted text-muted"
                    }`}
                  >
                    {formatNumber(count)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">
          Thao tác thêm, sửa, xoá đều được ghi vào nhật ký quản trị.
        </p>
      </div>

      {tab === "products" ? (
        <>
          {productsNeedSetup ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/35 bg-amber-soft/45 px-4 py-3 text-sm text-ink-soft">
              <p>
                {categories.length === 0 && providers.length === 0
                  ? "Chưa có danh mục và nhà cung cấp. Hãy tạo trước khi thêm sản phẩm tiếp thị."
                  : categories.length === 0
                    ? "Chưa có danh mục. Hãy tạo danh mục trước khi thêm sản phẩm tiếp thị."
                    : "Chưa có nhà cung cấp. Hãy tạo nhà cung cấp trước khi thêm sản phẩm tiếp thị."}
              </p>
              <div className="flex flex-wrap gap-2">
                {categories.length === 0 ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setTab("categories")}
                  >
                    Mở tab Danh mục
                  </button>
                ) : null}
                {providers.length === 0 ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setTab("providers")}
                  >
                    Mở tab Nhà cung cấp
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="sticky top-16 z-20 -mx-4 mt-3 bg-paper/90 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
            <form
              onSubmit={handleSearchSubmit}
              noValidate
              className="panel p-3"
              role="search"
              aria-label="Bộ lọc danh sách sản phẩm tiếp thị"
            >
              <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-[minmax(12rem,1.4fr)_repeat(4,minmax(8rem,1fr))_auto]">
                <div className="relative md:col-span-2 xl:col-span-1">
                  <label htmlFor="affiliate-search" className="sr-only">
                    Tìm kiếm sản phẩm theo tên, slug, mô tả hoặc lý do
                  </label>
                  <IconSearch
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    id="affiliate-search"
                    type="search"
                    className="input pl-9"
                    placeholder="Tên, slug, mô tả, lý do…"
                    value={queryDraft}
                    onChange={(event) => {
                      const next = event.target.value;
                      setQueryDraft(next);
                      if (!next.trim() && filters.q) {
                        applyFilter("q", "");
                      }
                    }}
                    autoComplete="off"
                  />
                </div>

                <select
                  aria-label="Lọc theo danh mục"
                  className="select"
                  value={filters.categoryId}
                  onChange={(event) =>
                    applyFilter("categoryId", event.target.value)
                  }
                >
                  <option value="">Mọi danh mục</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo nhà cung cấp"
                  className="select"
                  value={filters.providerId}
                  onChange={(event) =>
                    applyFilter("providerId", event.target.value)
                  }
                >
                  <option value="">Mọi nhà cung cấp</option>
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo trạng thái sản phẩm"
                  className="select"
                  value={filters.status}
                  onChange={(event) =>
                    applyFilter(
                      "status",
                      event.target.value as AffiliateProductFilterValues["status"],
                    )
                  }
                >
                  <option value="">Tất cả trạng thái</option>
                  {AFFILIATE_STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {affiliateStatusLabel(status)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo mức nổi bật"
                  className="select"
                  value={filters.featured}
                  onChange={(event) =>
                    applyFilter(
                      "featured",
                      event.target.value as AffiliateProductFilterValues["featured"],
                    )
                  }
                >
                  <option value="">Mọi mức nổi bật</option>
                  <option value="true">Nổi bật</option>
                  <option value="false">Không nổi bật</option>
                </select>

                <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-1">
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm flex-1 xl:flex-none"
                  >
                    <IconSearch />
                    Tìm
                  </button>
                  {activeFilters ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm flex-1 xl:flex-none"
                      onClick={handleResetFilters}
                    >
                      Xoá lọc
                    </button>
                  ) : null}
                </div>
              </div>
            </form>
          </div>

          <section className="panel mt-3 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="panel-title text-base">Sản phẩm tiếp thị</h2>
                  {data ? (
                    <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                      {formatNumber(data.total)} sản phẩm
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canWrite ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleDownloadTemplate()}
                        disabled={templatePending}
                      >
                        <IconDownload />
                        {templatePending
                          ? "Đang xuất mẫu…"
                          : "Xuất mẫu Excel"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setExcelImportOpen(true)}
                      >
                        <IconUpload />
                        Nhập Excel
                      </button>
                    </>
                  ) : null}
                  {activeFilters ? (
                    <span className="text-xs text-muted">
                      Đang áp dụng bộ lọc
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {productsQuery.isLoading ? <ListSkeleton /> : null}

            {productsQuery.isError ? (
              <div className="p-4">
                <ErrorState
                  title="Không thể tải danh sách sản phẩm"
                  message={errorMessage(
                    productsQuery.error,
                    "Không thể tải danh sách sản phẩm tiếp thị. Vui lòng thử lại.",
                  )}
                  onRetry={() => void productsQuery.refetch()}
                />
              </div>
            ) : null}

            {data && !productsQuery.isError ? (
              data.items.length === 0 ? (
                <div className="p-4">
                  {activeFilters ? (
                    <EmptyState
                      icon={<IconSearch className="h-5 w-5" />}
                      title="Không tìm thấy sản phẩm phù hợp"
                      description="Không có sản phẩm nào khớp bộ lọc hiện tại. Thử nới lỏng hoặc xoá bộ lọc để xem thêm."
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
                      icon={<IconBag className="h-5 w-5" />}
                      title="Chưa có sản phẩm tiếp thị"
                      description="Thêm sản phẩm đầu tiên để bắt đầu xây dựng Góc tiện ích cho app Flushy."
                      action={
                        canWrite ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              setDialog({ kind: "product", mode: "create" })
                            }
                          >
                            <IconPlus />
                            Thêm sản phẩm
                          </button>
                        ) : undefined
                      }
                    />
                  )}
                </div>
              ) : (
                <>
                  <div
                    className={`table-scroll transition-opacity ${
                      productsQuery.isFetching && !productsQuery.isLoading
                        ? "opacity-60"
                        : ""
                    }`}
                    aria-busy={productsQuery.isFetching || undefined}
                  >
                    <table className="data-table min-w-[78rem]">
                      <thead>
                        <tr>
                          <th>Sản phẩm</th>
                          <th>Bộ sưu tập & NCC</th>
                          <th>Giá & hoa hồng</th>
                          <th>Hiển thị</th>
                          <th>Hiệu suất</th>
                          <th>Cập nhật</th>
                          <th className="text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.items.map((product) => {
                          const category =
                            categoryById.get(product.categoryId) ?? null;
                          const visibility = affiliateVisibility(product);
                          const discount = discountPercent(
                            product.priceOriginal,
                            product.priceSale,
                          );
                          const ctr =
                            product.viewCount > 0
                              ? (product.clickCount * 100) / product.viewCount
                              : 0;
                          const mainPrice =
                            product.priceSale ?? product.priceOriginal;
                          const campaignLabel = campaignWindowLabel(
                            product.startsAt,
                            product.endsAt,
                          );
                          return (
                            <tr key={product.id}>
                              <td>
                                <div className="flex max-w-[25rem] min-w-[18rem] items-start gap-3">
                                  <ProductThumbnail
                                    product={product}
                                    category={category}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="font-display text-[0.96rem] leading-snug font-semibold text-ink">
                                        {product.name}
                                      </p>
                                      {product.featured ? (
                                        <span className="chip chip-warn">
                                          Nổi bật
                                        </span>
                                      ) : null}
                                    </div>
                                    <p
                                      className="mt-0.5 line-clamp-1 text-xs text-muted"
                                      title={product.shortDescription}
                                    >
                                      {product.shortDescription}
                                    </p>
                                    <p className="mono-code mt-1 line-clamp-1 text-[0.64rem] text-muted">
                                      {product.slug} · #{shortId(product.id, 8)}
                                    </p>
                                    <p
                                      className="mt-0.5 line-clamp-1 text-[0.68rem] text-muted"
                                      title={product.reason}
                                    >
                                      Vì sao: {product.reason}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <p className="text-xs font-medium whitespace-nowrap text-ink-soft">
                                  {product.categoryName}
                                </p>
                                <p className="mt-0.5 text-xs whitespace-nowrap text-muted">
                                  {product.providerName}
                                </p>
                                <p className="mt-0.5 text-[0.68rem] whitespace-nowrap text-muted">
                                  Thứ tự {formatNumber(product.displayOrder)}
                                </p>
                              </td>
                              <td>
                                {mainPrice !== null ? (
                                  <p className="flex flex-wrap items-baseline gap-1.5 whitespace-nowrap">
                                    <span className="text-xs font-semibold text-ink">
                                      {formatPriceVnd(mainPrice)}
                                    </span>
                                    {discount !== null &&
                                    product.priceOriginal !== null ? (
                                      <>
                                        <span className="text-[0.68rem] text-muted line-through">
                                          {formatPriceVnd(
                                            product.priceOriginal,
                                          )}
                                        </span>
                                        <span className="chip chip-danger">
                                          -{discount}%
                                        </span>
                                      </>
                                    ) : null}
                                  </p>
                                ) : (
                                  <p className="text-xs text-muted">
                                    Chưa có giá
                                  </p>
                                )}
                                <p className="mt-1 text-[0.68rem] whitespace-nowrap text-muted">
                                  {product.commissionRate !== null
                                    ? `Hoa hồng ${formatRatePercent(product.commissionRate)}`
                                    : "Chưa đặt hoa hồng"}
                                </p>
                              </td>
                              <td>
                                <StatusBadge tone={VISIBILITY_TONE[visibility]}>
                                  {AFFILIATE_VISIBILITY_LABELS[visibility]}
                                </StatusBadge>
                                <p
                                  className="mt-1 max-w-[12rem] truncate text-[0.68rem] text-muted"
                                  title={campaignLabel}
                                >
                                  {campaignLabel}
                                </p>
                                {product.status === "ACTIVE" &&
                                visibility !== "visible" ? (
                                  <p className="mt-0.5 max-w-[12rem] text-[0.68rem] leading-relaxed text-muted">
                                    Đang bật nhưng{" "}
                                    {visibility === "scheduled"
                                      ? "chưa tới lịch chiến dịch"
                                      : "đã hết chiến dịch"}
                                    .
                                  </p>
                                ) : null}
                              </td>
                              <td>
                                <p className="text-xs whitespace-nowrap text-ink-soft">
                                  <span className="font-semibold">
                                    {formatNumber(product.viewCount)}
                                  </span>{" "}
                                  lượt xem
                                </p>
                                <p className="mt-0.5 text-xs whitespace-nowrap text-ink-soft">
                                  <span className="font-semibold">
                                    {formatNumber(product.clickCount)}
                                  </span>{" "}
                                  lượt nhấp
                                </p>
                                <p className="mt-0.5 font-mono text-[0.64rem] whitespace-nowrap text-muted">
                                  CTR {formatRatePercent(ctr)}
                                </p>
                              </td>
                              <td>
                                <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                                  {formatDateTime(product.updatedAt)}
                                </span>
                                {product.createdBy?.trim() ? (
                                  <p
                                    className="mt-0.5 max-w-[9rem] truncate text-[0.64rem] text-muted"
                                    title={product.createdBy}
                                  >
                                    {product.createdBy}
                                  </p>
                                ) : null}
                              </td>
                              <td className="text-right">
                                {canWrite || canDelete ? (
                                  <div className="flex items-center justify-end gap-1.5">
                                    {canWrite ? (
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() =>
                                          openEditProduct(product)
                                        }
                                        aria-label={`Sửa ${product.name}`}
                                      >
                                        <IconEdit />
                                        Sửa
                                      </button>
                                    ) : null}
                                    {canDelete ? (
                                      <button
                                        type="button"
                                        className="icon-btn text-coral hover:bg-coral-soft/60"
                                        onClick={() =>
                                          openDeleteTarget({
                                            kind: "product",
                                            product,
                                          })
                                        }
                                        aria-label={`Xoá ${product.name}`}
                                        title="Xoá sản phẩm"
                                      >
                                        <IconTrash />
                                      </button>
                                    ) : null}
                                  </div>
                                ) : (
                                  <span className="text-[0.68rem] font-medium text-muted">
                                    Chỉ xem
                                  </span>
                                )}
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
                      / {formatNumber(total)} sản phẩm · Trang {page}/
                      {totalPages}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => goToPage(Math.max(1, page - 1))}
                        disabled={page <= 1 || productsQuery.isFetching}
                      >
                        <IconChevronLeft />
                        Trang trước
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          goToPage(Math.min(totalPages, page + 1))
                        }
                        disabled={
                          page >= totalPages || productsQuery.isFetching
                        }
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
        </>
      ) : null}

      {tab === "categories" ? (
        <section className="panel mt-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="panel-title text-base">Danh mục bộ sưu tập</h2>
              {categoriesQuery.data ? (
                <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                  {formatNumber(categories.length)} danh mục
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted">
              Ảnh minh hoạ chỉ dùng bộ ảnh ứng dụng Flushy.
            </p>
          </div>

          {categoriesQuery.isLoading ? <ListSkeleton /> : null}

          {categoriesQuery.isError ? (
            <div className="p-4">
              <ErrorState
                title="Không thể tải danh sách danh mục"
                message={errorMessage(
                  categoriesQuery.error,
                  "Không thể tải danh mục Góc tiện ích. Vui lòng thử lại.",
                )}
                onRetry={() => void categoriesQuery.refetch()}
              />
            </div>
          ) : null}

          {categoriesQuery.data && !categoriesQuery.isError ? (
            categories.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<IconBag className="h-5 w-5" />}
                  title="Chưa có danh mục"
                  description="Tạo danh mục bộ sưu tập đầu tiên để gom các sản phẩm cùng ngữ cảnh."
                  action={
                    canWrite ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          setDialog({ kind: "category", mode: "create" })
                        }
                      >
                        <IconPlus />
                        Thêm danh mục
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div
                className={`table-scroll transition-opacity ${
                  categoriesQuery.isFetching && !categoriesQuery.isLoading
                    ? "opacity-60"
                    : ""
                }`}
                aria-busy={categoriesQuery.isFetching || undefined}
              >
                <table className="data-table min-w-[58rem]">
                  <thead>
                    <tr>
                      <th>Danh mục</th>
                      <th>Slug & ảnh minh hoạ</th>
                      <th>Thứ tự</th>
                      <th>Sản phẩm</th>
                      <th>Trạng thái</th>
                      <th>Cập nhật</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((category) => {
                      const deleteBlocked = category.productCount > 0;
                      return (
                        <tr key={category.id}>
                          <td>
                            <div className="flex max-w-[24rem] min-w-[16rem] items-center gap-3">
                              <span className="inline-flex h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-muted">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={affiliateCategoryArtworkUrl(category)}
                                  alt=""
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              </span>
                              <div className="min-w-0">
                                <p className="font-display text-[0.96rem] leading-snug font-semibold text-ink">
                                  {category.name}
                                </p>
                                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">
                                  {category.description?.trim() ||
                                    "Chưa có mô tả"}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className="mono-code text-[0.68rem] text-ink-soft">
                              {category.slug}
                            </span>
                            <p className="mt-1 text-[0.68rem] text-muted">
                              {category.imageKey
                                ? category.imageKey
                                : "Tự động theo slug"}
                            </p>
                          </td>
                          <td>
                            <span className="font-mono text-xs text-ink-soft">
                              {formatNumber(category.displayOrder)}
                            </span>
                          </td>
                          <td>
                            <span className="font-mono text-xs text-ink-soft">
                              {formatNumber(category.productCount)}
                            </span>
                          </td>
                          <td>
                            <StatusBadge
                              tone={
                                category.status === "ACTIVE"
                                  ? "success"
                                  : "warn"
                              }
                            >
                              {affiliateStatusLabel(category.status)}
                            </StatusBadge>
                          </td>
                          <td>
                            <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                              {formatDateTime(category.updatedAt)}
                            </span>
                          </td>
                          <td className="text-right">
                            {canWrite || canDelete ? (
                              <div className="flex items-center justify-end gap-1.5">
                                {canWrite ? (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => openEditCategory(category)}
                                    aria-label={`Sửa ${category.name}`}
                                  >
                                    <IconEdit />
                                    Sửa
                                  </button>
                                ) : null}
                                {canDelete ? (
                                  <button
                                    type="button"
                                    className="icon-btn text-coral hover:bg-coral-soft/60"
                                    onClick={() =>
                                      openDeleteTarget({
                                        kind: "category",
                                        category,
                                      })
                                    }
                                    aria-label={`Xoá ${category.name}`}
                                    title={
                                      deleteBlocked
                                        ? "Cần chuyển hoặc xoá sản phẩm trong danh mục trước."
                                        : "Xoá danh mục"
                                    }
                                    disabled={deleteBlocked}
                                  >
                                    <IconTrash />
                                  </button>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-[0.68rem] font-medium text-muted">
                                Chỉ xem
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
        </section>
      ) : null}

      {tab === "providers" ? (
        <section className="panel mt-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="panel-title text-base">Nhà cung cấp tiếp thị</h2>
              {providersQuery.data ? (
                <span className="mono-code rounded-md bg-surface-muted px-2 py-0.5 text-[0.68rem] text-ink-soft">
                  {formatNumber(providers.length)} nhà cung cấp
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted">
              Liên kết sản phẩm chỉ được chấp nhận HTTPS trong tên miền cho
              phép.
            </p>
          </div>

          {providersQuery.isLoading ? <ListSkeleton /> : null}

          {providersQuery.isError ? (
            <div className="p-4">
              <ErrorState
                title="Không thể tải danh sách nhà cung cấp"
                message={errorMessage(
                  providersQuery.error,
                  "Không thể tải nhà cung cấp Góc tiện ích. Vui lòng thử lại.",
                )}
                onRetry={() => void providersQuery.refetch()}
              />
            </div>
          ) : null}

          {providersQuery.data && !providersQuery.isError ? (
            providers.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<IconBag className="h-5 w-5" />}
                  title="Chưa có nhà cung cấp"
                  description="Thêm nhà cung cấp và tên miền được phép trước khi tạo sản phẩm tiếp thị."
                  action={
                    canWrite ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          setDialog({ kind: "provider", mode: "create" })
                        }
                      >
                        <IconPlus />
                        Thêm nhà cung cấp
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div
                className={`table-scroll transition-opacity ${
                  providersQuery.isFetching && !providersQuery.isLoading
                    ? "opacity-60"
                    : ""
                }`}
                aria-busy={providersQuery.isFetching || undefined}
              >
                <table className="data-table min-w-[64rem]">
                  <thead>
                    <tr>
                      <th>Nhà cung cấp</th>
                      <th>Website</th>
                      <th>Tên miền cho phép</th>
                      <th>Sản phẩm</th>
                      <th>Trạng thái</th>
                      <th>Cập nhật</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {providers.map((provider) => {
                      const deleteBlocked = provider.productCount > 0;
                      const domains = provider.allowedDomains
                        .split(",")
                        .map((domain) => domain.trim())
                        .filter(Boolean);
                      return (
                        <tr key={provider.id}>
                          <td>
                            <div className="max-w-[18rem] min-w-[12rem]">
                              <p className="font-display text-[0.96rem] leading-snug font-semibold text-ink">
                                {provider.name}
                              </p>
                              <p className="mono-code mt-0.5 text-[0.64rem] text-muted">
                                {provider.slug}
                              </p>
                            </div>
                          </td>
                          <td>
                            {provider.websiteUrl.startsWith("https://") ? (
                              <a
                                href={provider.websiteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-[15rem] items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline"
                              >
                                <span className="truncate">
                                  {provider.websiteUrl}
                                </span>
                                <IconExternal className="h-3.5 w-3.5 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-xs text-muted">
                                {provider.websiteUrl}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="flex max-w-[18rem] flex-wrap gap-1">
                              {domains.map((domain) => (
                                <span
                                  key={domain}
                                  className="mono-code rounded-md bg-surface-muted px-1.5 py-0.5 text-[0.62rem] text-ink-soft"
                                >
                                  {domain}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td>
                            <span className="font-mono text-xs text-ink-soft">
                              {formatNumber(provider.productCount)}
                            </span>
                          </td>
                          <td>
                            <StatusBadge
                              tone={
                                provider.status === "ACTIVE"
                                  ? "success"
                                  : "warn"
                              }
                            >
                              {affiliateStatusLabel(provider.status)}
                            </StatusBadge>
                          </td>
                          <td>
                            <span className="font-mono text-[0.7rem] whitespace-nowrap text-muted">
                              {formatDateTime(provider.updatedAt)}
                            </span>
                          </td>
                          <td className="text-right">
                            {canWrite || canDelete ? (
                              <div className="flex items-center justify-end gap-1.5">
                                {canWrite ? (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => openEditProvider(provider)}
                                    aria-label={`Sửa ${provider.name}`}
                                  >
                                    <IconEdit />
                                    Sửa
                                  </button>
                                ) : null}
                                {canDelete ? (
                                  <button
                                    type="button"
                                    className="icon-btn text-coral hover:bg-coral-soft/60"
                                    onClick={() =>
                                      openDeleteTarget({
                                        kind: "provider",
                                        provider,
                                      })
                                    }
                                    aria-label={`Xoá ${provider.name}`}
                                    title={
                                      deleteBlocked
                                        ? "Cần chuyển hoặc xoá sản phẩm của nhà cung cấp trước."
                                        : "Xoá nhà cung cấp"
                                    }
                                    disabled={deleteBlocked}
                                  >
                                    <IconTrash />
                                  </button>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-[0.68rem] font-medium text-muted">
                                Chỉ xem
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
        </section>
      ) : null}

      {dialog?.kind === "product" ? (
        <AffiliateProductFormDialog
          mode={dialog.mode}
          product={dialog.mode === "edit" ? dialog.product : undefined}
          categories={categories}
          providers={providers}
          pending={dialogPending}
          error={dialogError}
          onClearError={() => setDialogError(null)}
          onSubmit={(values) => handleProductSubmit(dialog, values)}
          onClose={closeDialog}
        />
      ) : null}

      {dialog?.kind === "category" ? (
        <AffiliateCategoryFormDialog
          mode={dialog.mode}
          category={dialog.mode === "edit" ? dialog.category : undefined}
          pending={dialogPending}
          error={dialogError}
          onClearError={() => setDialogError(null)}
          onSubmit={(values) => handleCategorySubmit(dialog, values)}
          onClose={closeDialog}
        />
      ) : null}

      {dialog?.kind === "provider" ? (
        <AffiliateProviderFormDialog
          mode={dialog.mode}
          provider={dialog.mode === "edit" ? dialog.provider : undefined}
          pending={dialogPending}
          error={dialogError}
          onClearError={() => setDialogError(null)}
          onSubmit={(values) => handleProviderSubmit(dialog, values)}
          onClose={closeDialog}
        />
      ) : null}

      {excelImportOpen && canWrite ? (
        <AffiliateExcelImportDialog
          templatePending={templatePending}
          onDownloadTemplate={handleDownloadTemplate}
          onImported={handleExcelImported}
          onClose={() => setExcelImportOpen(false)}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={
          deleteTarget?.kind === "product"
            ? "Xoá sản phẩm tiếp thị?"
            : deleteTarget?.kind === "category"
              ? "Xoá danh mục?"
              : "Xoá nhà cung cấp?"
        }
        description={
          deleteTarget?.kind === "product" ? (
            <span>
              Bạn sắp xoá sản phẩm{" "}
              <strong>{deleteTarget.product.name}</strong>. Toàn bộ lượt xem và
              lượt nhấp của sản phẩm cũng sẽ bị xoá. Hành động này không thể
              hoàn tác.
            </span>
          ) : deleteTarget?.kind === "category" ? (
            <span>
              Bạn sắp xoá danh mục{" "}
              <strong>{deleteTarget.category.name}</strong>. Hành động này
              không thể hoàn tác.
            </span>
          ) : deleteTarget?.kind === "provider" ? (
            <span>
              Bạn sắp xoá nhà cung cấp{" "}
              <strong>{deleteTarget.provider.name}</strong>. Hành động này
              không thể hoàn tác.
            </span>
          ) : undefined
        }
        confirmLabel={
          deleteTarget?.kind === "product"
            ? "Xoá sản phẩm"
            : deleteTarget?.kind === "category"
              ? "Xoá danh mục"
              : "Xoá nhà cung cấp"
        }
        isPending={deletePending}
        error={deleteError}
        onConfirm={handleDelete}
        onClose={closeDeleteDialog}
      />
    </div>
  );
}
