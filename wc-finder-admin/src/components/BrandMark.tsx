export function FlushyMark({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-amber text-brand-950 shadow-[0_10px_24px_-12px_rgba(217,138,43,0.85)] ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-[62%] w-[62%]" fill="none">
        <path
          d="M12 3.2c3.5 4.2 6.2 7.3 6.2 10.5a6.2 6.2 0 1 1-12.4 0C5.8 10.5 8.5 7.4 12 3.2Z"
          fill="currentColor"
        />
        <path
          d="M9.1 13.9a2.9 2.9 0 0 0 2.9 2.9"
          stroke="#fffdf8"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export default function BrandMark({
  onDark = false,
  compact = false,
}: {
  onDark?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <FlushyMark className={compact ? "h-9 w-9 rounded-[0.7rem]" : "h-10 w-10"} />
      <div className="min-w-0">
        <p
          className={`font-display leading-tight font-semibold ${
            compact ? "text-[1.05rem]" : "text-[1.14rem]"
          } ${onDark ? "text-white" : "text-ink"}`}
        >
          Flushy Ops
        </p>
        <p
          className={`font-mono text-[0.6rem] leading-tight font-semibold tracking-[0.2em] uppercase ${
            onDark ? "text-teal-100/60" : "text-muted"
          }`}
        >
          WC Finder Console
        </p>
      </div>
    </div>
  );
}
