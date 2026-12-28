"use client";

import { AFFILIATE_ARTWORKS } from "@/lib/affiliate";
import type { AffiliateArtworkKey } from "@/lib/types";
import { IconCheck } from "./icons";

export interface AffiliateArtworkPickerProps {
  name: string;
  value: AffiliateArtworkKey | "";
  onChange: (value: AffiliateArtworkKey | "") => void;
  disabled?: boolean;
  allowAuto?: boolean;
  autoLabel?: string;
  autoDescription?: string;
}

export default function AffiliateArtworkPicker({
  name,
  value,
  onChange,
  disabled = false,
  allowAuto = false,
  autoLabel = "Tự động theo bộ sưu tập",
  autoDescription = "Dùng ảnh bìa mặc định của bộ sưu tập khi không chọn ảnh riêng.",
}: AffiliateArtworkPickerProps) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup">
      {allowAuto ? (
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors sm:col-span-2 ${
            value === ""
              ? "border-brand-600 bg-brand-100/40 ring-2 ring-brand-600/15"
              : "border-line bg-surface hover:border-line-strong"
          } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={value === ""}
            onChange={() => onChange("")}
            disabled={disabled}
          />
          <span
            className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
              value === ""
                ? "border-brand-700 bg-brand-700 text-white"
                : "border-line-strong bg-surface"
            }`}
            aria-hidden="true"
          >
            {value === "" ? <IconCheck className="h-2.5 w-2.5" /> : null}
          </span>
          <span className="min-w-0">
            <span className="block font-display text-sm font-semibold text-ink">
              {autoLabel}
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted">
              {autoDescription}
            </span>
          </span>
        </label>
      ) : null}

      {AFFILIATE_ARTWORKS.map((artwork) => {
        const selected = value === artwork.key;
        return (
          <label
            key={artwork.key}
            className={`block cursor-pointer rounded-xl border p-2.5 transition-colors ${
              selected
                ? "border-brand-600 bg-brand-100/30 ring-2 ring-brand-600/15"
                : "border-line bg-surface hover:border-line-strong"
            } ${artwork.wide ? "sm:col-span-2" : ""} ${
              disabled ? "cursor-not-allowed opacity-60" : ""
            }`}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={selected}
              onChange={() => onChange(artwork.key)}
              disabled={disabled}
              aria-label={`${artwork.label} — ${artwork.description}`}
            />
            <span className="relative block overflow-hidden rounded-lg border border-line bg-surface-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={artwork.url}
                alt=""
                loading="lazy"
                className={`block w-full object-cover ${
                  artwork.wide ? "aspect-video" : "aspect-square"
                }`}
              />
              {selected ? (
                <span
                  className="absolute top-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-white shadow-card"
                  aria-hidden="true"
                >
                  <IconCheck className="h-3.5 w-3.5" />
                </span>
              ) : null}
              <span className="absolute bottom-2 left-2 rounded-md bg-[#062f32]/75 px-2 py-0.5 font-mono text-[0.6rem] font-semibold tracking-wide text-white uppercase backdrop-blur-sm">
                {artwork.wide ? "16:9" : "1:1"}
              </span>
            </span>
            <span className="mt-2 flex items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="block font-display text-sm font-semibold text-ink">
                  {artwork.label}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  {artwork.description}
                </span>
              </span>
              {selected ? (
                <span className="chip chip-success shrink-0">Đang chọn</span>
              ) : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
