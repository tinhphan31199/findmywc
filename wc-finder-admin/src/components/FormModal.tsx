"use client";

import { useEffect, useId } from "react";
import type { ReactNode } from "react";
import { IconClose } from "./icons";

export interface FormModalProps {
  kicker: string;
  title: string;
  description?: ReactNode;
  busy?: boolean;
  widthClass?: string;
  onClose: () => void;
  children: ReactNode;
}

export default function FormModal({
  kicker,
  title,
  description,
  busy = false,
  widthClass = "w-[min(100%,44rem)]",
  onClose,
  children,
}: FormModalProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        className={`modal-card ${widthClass}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface/95 px-5 py-4 backdrop-blur sm:px-6">
          <div className="min-w-0">
            <p className="page-kicker text-[0.62rem]">{kicker}</p>
            <h2
              id={titleId}
              className="mt-1 font-display text-lg leading-snug font-semibold text-ink"
            >
              {title}
            </h2>
            {description ? (
              <div
                id={descriptionId}
                className="mt-1 text-xs leading-relaxed text-muted"
              >
                {description}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="icon-btn shrink-0"
            onClick={onClose}
            disabled={busy}
            aria-label="Đóng hộp thoại"
          >
            <IconClose />
          </button>
        </div>

        <div className="px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  );
}
