"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";
import FormModal from "./FormModal";
import AffiliateArtworkPicker from "./AffiliateArtworkPicker";
import {
  EMPTY_AFFILIATE_CATEGORY_FORM,
  AFFILIATE_STATUS_OPTIONS,
  affiliateCategoryToFormValues,
  affiliateStatusLabel,
  validateAffiliateCategoryForm,
} from "@/lib/affiliate";
import type {
  AffiliateCategoryFormErrors,
  AffiliateCategoryFormField,
  AffiliateCategoryFormValues,
} from "@/lib/affiliate";
import type { AffiliateCategory, AffiliateStatus } from "@/lib/types";

function Spinner() {
  return (
    <span
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
      aria-hidden="true"
    />
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} role="alert" className="field-error">
      {message}
    </p>
  );
}

export interface AffiliateCategoryFormDialogProps {
  mode: "create" | "edit";
  category?: AffiliateCategory;
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: AffiliateCategoryFormValues) => void | Promise<void>;
  onClose: () => void;
}

export default function AffiliateCategoryFormDialog({
  mode,
  category,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: AffiliateCategoryFormDialogProps) {
  const [values, setValues] = useState<AffiliateCategoryFormValues>(() =>
    category
      ? affiliateCategoryToFormValues(category)
      : { ...EMPTY_AFFILIATE_CATEGORY_FORM },
  );
  const [errors, setErrors] = useState<AffiliateCategoryFormErrors>({});
  const baseId = useId();
  const fieldId = (field: AffiliateCategoryFormField) => `${baseId}-${field}`;
  const errorId = (field: AffiliateCategoryFormField) =>
    `${baseId}-${field}-error`;
  const isEdit = mode === "edit";

  function updateField<K extends AffiliateCategoryFormField>(
    field: K,
    value: AffiliateCategoryFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }
      const next = { ...current };
      delete next[field];
      return next;
    });
    onClearError?.();
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const nextErrors = validateAffiliateCategoryForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    await onSubmit(values);
  }

  return (
    <FormModal
      kicker="Góc tiện ích"
      title={isEdit ? "Sửa danh mục" : "Thêm danh mục"}
      description="Danh mục gom các sản phẩm cùng ngữ cảnh và dùng ảnh minh hoạ của ứng dụng Flushy."
      busy={pending}
      widthClass="w-[min(100%,44rem)]"
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={fieldId("name")} className="label">
              Tên danh mục <span className="text-coral">*</span>
            </label>
            <input
              id={fieldId("name")}
              type="text"
              className="input"
              value={values.name}
              onChange={(event) => updateField("name", event.target.value)}
              placeholder="Ví dụ: Bộ cứu hộ khi đi WC công cộng"
              maxLength={150}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? errorId("name") : undefined}
            />
            <FieldError id={errorId("name")} message={errors.name} />
          </div>

          <div>
            <label htmlFor={fieldId("slug")} className="label">
              Slug
            </label>
            <input
              id={fieldId("slug")}
              type="text"
              className="input font-mono"
              value={values.slug}
              onChange={(event) => updateField("slug", event.target.value)}
              placeholder="Tự tạo từ tên nếu để trống"
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              aria-invalid={errors.slug ? true : undefined}
              aria-describedby={errors.slug ? errorId("slug") : undefined}
            />
            <FieldError id={errorId("slug")} message={errors.slug} />
            <p className="hint">
              {isEdit
                ? "Để trống để giữ nguyên slug hiện tại."
                : "Có thể nhập tiếng Việt, hệ thống sẽ tự chuẩn hoá."}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor={fieldId("description")} className="label">
            Mô tả
          </label>
          <textarea
            id={fieldId("description")}
            className="textarea"
            rows={2}
            value={values.description}
            onChange={(event) =>
              updateField("description", event.target.value)
            }
            placeholder="Mô tả ngắn gọn về bộ sưu tập…"
            maxLength={2000}
            disabled={pending}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={
              errors.description ? errorId("description") : undefined
            }
          />
          <FieldError id={errorId("description")} message={errors.description} />
        </div>

        <fieldset>
          <legend className="label">Ảnh minh hoạ</legend>
          <p className="hint mt-0 mb-2.5">
            Chỉ dùng bộ ảnh minh hoạ của ứng dụng Flushy (không dùng ảnh sản
            phẩm thật).
          </p>
          <AffiliateArtworkPicker
            name={fieldId("imageKey")}
            value={values.imageKey}
            onChange={(value) => updateField("imageKey", value)}
            disabled={pending}
            allowAuto
            autoLabel="Tự động theo slug"
            autoDescription="App sẽ tự chọn ảnh bộ sưu tập theo slug; mặc định là Bộ WC công cộng."
          />
          <FieldError id={errorId("imageKey")} message={errors.imageKey} />
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={fieldId("displayOrder")} className="label">
              Thứ tự hiển thị
            </label>
            <input
              id={fieldId("displayOrder")}
              type="text"
              inputMode="numeric"
              className="input font-mono"
              value={values.displayOrder}
              onChange={(event) =>
                updateField("displayOrder", event.target.value)
              }
              placeholder="0"
              maxLength={7}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.displayOrder ? true : undefined}
              aria-describedby={
                errors.displayOrder ? errorId("displayOrder") : undefined
              }
            />
            <FieldError
              id={errorId("displayOrder")}
              message={errors.displayOrder}
            />
            <p className="hint">Số nhỏ hơn hiển thị trước trên app.</p>
          </div>

          <div>
            <label htmlFor={fieldId("status")} className="label">
              Trạng thái
            </label>
            <select
              id={fieldId("status")}
              className="select"
              value={values.status}
              onChange={(event) =>
                updateField("status", event.target.value as AffiliateStatus)
              }
              disabled={pending}
              aria-invalid={errors.status ? true : undefined}
              aria-describedby={errors.status ? errorId("status") : undefined}
            >
              {AFFILIATE_STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {affiliateStatusLabel(status)}
                </option>
              ))}
            </select>
            <FieldError id={errorId("status")} message={errors.status} />
          </div>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-coral/25 bg-coral-soft/50 px-3.5 py-2.5 text-sm leading-relaxed text-[#8f3524]"
          >
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={pending}
          >
            Huỷ
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? <Spinner /> : null}
            {pending ? "Đang lưu…" : isEdit ? "Lưu thay đổi" : "Tạo danh mục"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
