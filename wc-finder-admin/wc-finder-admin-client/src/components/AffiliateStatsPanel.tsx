"use client";

import ErrorState from "./ErrorState";
import Skeleton from "./Skeleton";
import { errorMessage } from "@/lib/client";
import {
  AFFILIATE_STATS_DAY_OPTIONS,
  affiliateArtworkMediaUrl,
  formatRatePercent,
} from "@/lib/affiliate";
import { formatNumber } from "@/lib/format";
import type { AffiliateStats } from "@/lib/types";

export interface AffiliateStatsPanelProps {
  stats: AffiliateStats | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: unknown;
  days: number;
  onDaysChange: (days: number) => void;
  onRetry: () => void;
  onOpenProduct?: (productName: string) => void;
}

export default function AffiliateStatsPanel({
  stats,
  isLoading,
  isFetching,
  error,
  days,
  onDaysChange,
  onRetry,
  onOpenProduct,
}: AffiliateStatsPanelProps) {
  const showSkeleton = isLoading && !stats;
  const showError = Boolean(error) && !stats;
  const activeDays = stats?.days ?? days;

  return (
    <section
      className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
      aria-label="Tổng quan Góc tiện ích"
    >
      <div className="grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
        <div className="relative min-h-[13.5rem] overflow-hidden bg-brand-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={affiliateArtworkMediaUrl("AFFILIATE_HERO")}
            alt="Bé giấy Flushy mang túi đồ tiện ích trước nhà vệ sinh"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#062f32]/90 via-[#062f32]/25 to-transparent"
            aria-hidden="true"
          />
          <div className="relative flex h-full min-h-[13.5rem] flex-col justify-end p-5 text-white">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-2.5 py-1 font-mono text-[0.62rem] font-semibold tracking-[0.12em] uppercase backdrop-blur-sm">
              Tiếp thị liên kết
            </span>
            <h2 className="mt-2.5 font-display text-xl leading-snug font-semibold">
              Góc tiện ích Flushy
            </h2>
            <p className="mt-1.5 max-w-[19rem] text-xs leading-relaxed text-white/85">
              Bộ sưu tập sản phẩm hữu ích do admin duyệt thủ công. App chỉ
              nhận liên kết HTTPS đã kiểm tra qua endpoint chuyển hướng.
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="page-kicker text-[0.62rem]">
                Hiệu suất tiếp thị liên kết
              </p>
              <h3 className="panel-title mt-0.5 text-base">
                Số liệu {activeDays} ngày gần nhất
              </h3>
            </div>
            <div
              className="inline-flex rounded-lg border border-line bg-paper p-0.5"
              role="group"
              aria-label="Khoảng thời gian thống kê"
            >
              {AFFILIATE_STATS_DAY_OPTIONS.map((option) => {
                const selected = option === days;
                return (
                  <button
                    key={option}
                    type="button"
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      selected
                        ? "bg-surface text-ink shadow-card"
                        : "text-muted hover:text-ink"
                    }`}
                    aria-pressed={selected}
                    onClick={() => onDaysChange(option)}
                    disabled={isFetching && selected}
                  >
                    {option} ngày
                  </button>
                );
              })}
            </div>
          </div>

          {showSkeleton ? (
            <div className="mt-4 space-y-3" aria-busy="true">
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="rounded-xl border border-line bg-paper/50 p-3"
                  >
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="mt-3 h-6 w-16" />
                    <Skeleton className="mt-2 h-3 w-full" />
                  </div>
                ))}
              </div>
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : null}

          {showError ? (
            <ErrorState
              className="mt-4"
              title="Không thể tải số liệu Góc tiện ích"
              message={errorMessage(
                error,
                "Không thể tải thống kê tiếp thị liên kết. Vui lòng thử lại.",
              )}
              onRetry={onRetry}
            />
          ) : null}

          {stats ? (
            <div
              className={`mt-4 transition-opacity ${
                isFetching ? "opacity-60" : ""
              }`}
              aria-busy={isFetching || undefined}
            >
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-line bg-paper/50 p-3">
                  <p className="font-mono text-[0.6rem] font-semibold tracking-[0.14em] text-muted uppercase">
                    Sản phẩm
                  </p>
                  <p className="metric-value mt-1.5 text-2xl leading-none font-semibold text-ink">
                    {formatNumber(stats.activeProducts)}
                  </p>
                  <p className="mt-1.5 text-[0.7rem] leading-relaxed text-muted">
                    Đang bật / {formatNumber(stats.totalProducts)} tổng ·{" "}
                    {formatNumber(stats.featuredProducts)} nổi bật ·{" "}
                    {formatNumber(stats.hiddenProducts)} ẩn
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-paper/50 p-3">
                  <p className="font-mono text-[0.6rem] font-semibold tracking-[0.14em] text-muted uppercase">
                    Danh mục
                  </p>
                  <p className="metric-value mt-1.5 text-2xl leading-none font-semibold text-ink">
                    {formatNumber(stats.activeCategories)}
                  </p>
                  <p className="mt-1.5 text-[0.7rem] leading-relaxed text-muted">
                    Đang bật / {formatNumber(stats.totalCategories)} danh mục
                    tổng.
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-paper/50 p-3">
                  <p className="font-mono text-[0.6rem] font-semibold tracking-[0.14em] text-muted uppercase">
                    Nhà cung cấp
                  </p>
                  <p className="metric-value mt-1.5 text-2xl leading-none font-semibold text-ink">
                    {formatNumber(stats.activeProviders)}
                  </p>
                  <p className="mt-1.5 text-[0.7rem] leading-relaxed text-muted">
                    Đang bật / {formatNumber(stats.totalProviders)} nhà cung
                    cấp tổng.
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-brand-100/35 p-3">
                  <p className="font-mono text-[0.6rem] font-semibold tracking-[0.14em] text-brand-700 uppercase">
                    {activeDays} ngày qua
                  </p>
                  <p className="metric-value mt-1.5 text-2xl leading-none font-semibold text-ink">
                    {formatNumber(stats.periodViews)}
                    <span className="ml-1 text-xs font-medium text-muted">
                      xem
                    </span>
                  </p>
                  <p className="mt-1.5 text-[0.7rem] leading-relaxed text-muted">
                    {formatNumber(stats.periodClicks)} lượt nhấp · CTR{" "}
                    {formatRatePercent(stats.periodClickThroughRate)}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[0.7rem] text-muted">
                <span>
                  Tổng cộng:{" "}
                  <strong className="font-semibold text-ink-soft">
                    {formatNumber(stats.totalViews)}
                  </strong>{" "}
                  lượt xem
                </span>
                <span>
                  <strong className="font-semibold text-ink-soft">
                    {formatNumber(stats.totalClicks)}
                  </strong>{" "}
                  lượt nhấp
                </span>
                <span>
                  Tỷ lệ nhấp tổng:{" "}
                  <strong className="font-semibold text-ink-soft">
                    {formatRatePercent(
                      stats.totalViews > 0
                        ? (stats.totalClicks * 100) / stats.totalViews
                        : 0,
                    )}
                  </strong>
                </span>
              </div>

              <div className="mt-3 rounded-xl border border-line bg-paper/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-xs font-semibold text-ink">
                    Sản phẩm dẫn đầu trong {activeDays} ngày
                  </h4>
                  <span className="text-[0.68rem] text-muted">
                    Xếp theo lượt nhấp
                  </span>
                </div>
                {stats.topProducts.length === 0 ? (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Chưa có lượt xem hoặc lượt nhấp nào trong {activeDays} ngày
                    qua. Số liệu sẽ xuất hiện khi người dùng mở app và bấm xem
                    ưu đãi.
                  </p>
                ) : (
                  <ol className="mt-2 space-y-1.5">
                    {stats.topProducts.map((product, index) => (
                      <li
                        key={product.productId}
                        className="flex items-center gap-2.5 rounded-lg border border-line/70 bg-surface px-2.5 py-2"
                      >
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand-100 font-mono text-[0.64rem] font-semibold text-brand-700">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          {onOpenProduct ? (
                            <button
                              type="button"
                              className="block max-w-full truncate text-left text-xs font-semibold text-ink hover:text-brand-700 hover:underline"
                              onClick={() => onOpenProduct(product.name)}
                              title={product.name}
                            >
                              {product.name}
                            </button>
                          ) : (
                            <p className="truncate text-xs font-semibold text-ink">
                              {product.name}
                            </p>
                          )}
                          <p className="mono-code mt-0.5 text-[0.62rem] text-muted">
                            {formatNumber(product.viewCount)} xem ·{" "}
                            {formatNumber(product.clickCount)} nhấp
                          </p>
                        </div>
                        <span className="chip chip-neutral shrink-0">
                          CTR {formatRatePercent(product.clickThroughRate)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
