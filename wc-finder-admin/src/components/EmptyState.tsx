import type { ReactNode } from "react";
import { IconInbox } from "./icons";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export default function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-surface-muted/50 px-6 py-10 text-center ${className}`}
    >
      <span
        className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-brand-700 shadow-card"
        aria-hidden="true"
      >
        {icon ?? <IconInbox className="h-5 w-5" />}
      </span>
      <p className="font-display text-base font-semibold text-ink">{title}</p>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
