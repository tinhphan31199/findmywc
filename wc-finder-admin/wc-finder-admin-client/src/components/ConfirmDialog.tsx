"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { IconAlert, IconClose } from "./icons";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  isPending?: boolean;
  error?: string | null;
  confirmPhrase?: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

export default function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) {
    return null;
  }
  return <ConfirmDialogContent {...props} />;
}

function ConfirmDialogContent({
  title,
  description,
  confirmLabel = "Xác nhận",
  cancelLabel = "Huỷ",
  tone = "danger",
  isPending = false,
  error,
  confirmPhrase,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [phrase, setPhrase] = useState("");
  const titleId = useId();
  const descriptionId = useId();
  const phraseId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const requiresPhrase = typeof confirmPhrase === "string" && confirmPhrase.length > 0;
  const phraseMatches =
    !requiresPhrase || phrase.trim() === (confirmPhrase ?? "").trim();
  const canConfirm = phraseMatches && !isPending;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isPending) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isPending, onClose]);

  useEffect(() => {
    if (requiresPhrase) {
      inputRef.current?.focus();
    } else {
      cancelRef.current?.focus();
    }
  }, [requiresPhrase]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canConfirm) {
      void onConfirm();
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPending) {
          onClose();
        }
      }}
    >
      <div
        className="modal-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        <div className="p-6">
          <div className="flex items-start gap-3">
            <span
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                tone === "danger"
                  ? "bg-coral-soft text-coral"
                  : "bg-brand-100 text-brand-700"
              }`}
              aria-hidden="true"
            >
              <IconAlert className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <h2
                  id={titleId}
                  className="font-display text-lg leading-snug font-semibold text-ink"
                >
                  {title}
                </h2>
                <button
                  type="button"
                  className="icon-btn shrink-0"
                  onClick={onClose}
                  disabled={isPending}
                  aria-label="Đóng hộp thoại"
                >
                  <IconClose />
                </button>
              </div>
              {description ? (
                <div
                  id={descriptionId}
                  className="mt-2 text-sm leading-relaxed text-ink-soft"
                >
                  {description}
                </div>
              ) : null}
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            {requiresPhrase ? (
              <div className="mt-5">
                <label htmlFor={phraseId} className="label">
                  Nhập{" "}
                  <span className="mono-code font-semibold text-ink">
                    {confirmPhrase}
                  </span>{" "}
                  để xác nhận
                </label>
                <input
                  ref={inputRef}
                  id={phraseId}
                  type="text"
                  className="input font-mono"
                  value={phrase}
                  onChange={(event) => setPhrase(event.target.value)}
                  placeholder={`Nhập chính xác: ${confirmPhrase}`}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={isPending}
                />
              </div>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-coral/25 bg-coral-soft/50 px-3.5 py-2.5 text-sm leading-relaxed text-[#8f3524]"
              >
                {error}
              </p>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                ref={cancelRef}
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={isPending}
              >
                {cancelLabel}
              </button>
              <button
                type="submit"
                className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`}
                disabled={!canConfirm}
              >
                {isPending ? (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                    aria-hidden="true"
                  />
                ) : null}
                {isPending ? "Đang xử lý…" : confirmLabel}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
