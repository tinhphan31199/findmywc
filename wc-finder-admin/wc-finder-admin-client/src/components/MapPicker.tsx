"use client";

import dynamic from "next/dynamic";

export interface MapPickerProps {
  latitude: number | null;
  longitude: number | null;
  onPick: (latitude: number, longitude: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

const DEFAULT_MAP_ARIA_LABEL =
  "Bản đồ chọn vị trí WC. Nhấp vào bản đồ hoặc kéo ghim để chọn tọa độ.";

const LeafletMapCanvas = dynamic(() => import("./LeafletMapCanvas"), {
  ssr: false,
  loading: () => (
    <div
      className="flex h-72 w-full items-center justify-center rounded-xl border border-line bg-surface-muted"
      role="status"
      aria-live="polite"
    >
      <span className="text-xs font-medium text-muted">Đang tải bản đồ…</span>
    </div>
  ),
});

export default function MapPicker({
  latitude,
  longitude,
  onPick,
  disabled = false,
  ariaLabel = DEFAULT_MAP_ARIA_LABEL,
}: MapPickerProps) {
  return (
    <div
      className={disabled ? "pointer-events-none opacity-70" : undefined}
      aria-disabled={disabled || undefined}
    >
      <LeafletMapCanvas
        latitude={latitude}
        longitude={longitude}
        onPick={onPick}
        ariaLabel={ariaLabel}
      />
    </div>
  );
}
