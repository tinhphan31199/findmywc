import { IconAlert, IconRefresh } from "./icons";

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export default function ErrorState({
  title = "Không thể tải dữ liệu",
  message = "Đã xảy ra lỗi khi kết nối máy chủ. Vui lòng thử lại.",
  onRetry,
  retryLabel = "Thử lại",
  className = "",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-start gap-4 rounded-2xl border border-coral/25 bg-coral-soft/45 p-5 sm:flex-row sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-coral shadow-card"
          aria-hidden="true"
        >
          <IconAlert className="h-4.5 w-4.5" />
        </span>
        <div>
          <p className="font-display text-base font-semibold text-ink">{title}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={onRetry}>
          <IconRefresh />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
