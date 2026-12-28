"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";
import FormModal from "./FormModal";
import {
  AFFILIATE_STATUS_OPTIONS,
  EMPTY_AFFILIATE_PROVIDER_FORM,
  affiliateProviderToFormValues,
  affiliateStatusLabel,
  validateAffiliateProviderForm,
} from "@/lib/affiliate";
import type {
  AffiliateProviderFormErrors,
  AffiliateProviderFormField,
  AffiliateProviderFormValues,
} from "@/lib/affiliate";
import type { AffiliateProvider, AffiliateStatus } from "@/lib/types";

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

export interface AffiliateProviderFormDialogProps {
  mode: "create" | "edit";
  provider?: AffiliateProvider;
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: AffiliateProviderFormValues) => void | Promise<void>;
  onClose: () => void;
}

export default function AffiliateProviderFormDialog({
  mode,
  provider,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: AffiliateProviderFormDialogProps) {
  const [values, setValues] = useState<AffiliateProviderFormValues>(() =>
    provider
      ? affiliateProviderToFormValues(provider)
      : { ...EMPTY_AFFILIATE_PROVIDER_FORM },
  );
  const [errors, setErrors] = useState<AffiliateProviderFormErrors>({});
  const baseId = useId();
  const fieldId = (field: AffiliateProviderFormField) => `${baseId}-${field}`;
  const errorId = (field: AffiliateProviderFormField) =>
    `${baseId}-${field}-error`;
  const isEdit = mode === "edit";

  function updateField<K extends AffiliateProviderFormField>(
    field: K,
    value: AffiliateProviderFormValues[K],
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
    const nextErrors = validateAffiliateProviderForm(values);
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
      title={isEdit ? "Sửa nhà cung cấp" : "Thêm nhà cung cấp"}
      description="Nhà cung cấp quy định tên miền được phép cho liên kết tiếp thị (chỉ HTTPS)."
      busy={pending}
      widthClass="w-[min(100%,40rem)]"
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={fieldId("name")} className="label">
              Tên nhà cung cấp <span className="text-coral">*</span>
            </label>
            <input
              id={fieldId("name")}
              type="text"
              className="input"
              value={values.name}
              onChange={(event) => updateField("name", event.target.value)}
              placeholder="Ví dụ: Shopee"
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
          <label htmlFor={fieldId("websiteUrl")} className="label">
            Địa chỉ website <span className="text-coral">*</span>
          </label>
          <input
            id={fieldId("websiteUrl")}
            type="text"
            inputMode="url"
            className="input font-mono"
            value={values.websiteUrl}
            onChange={(event) =>
              updateField("websiteUrl", event.target.value)
            }
            placeholder="https://shopee.vn/"
            maxLength={500}
            autoComplete="off"
            spellCheck={false}
            disabled={pending}
            aria-invalid={errors.websiteUrl ? true : undefined}
            aria-describedby={
              errors.websiteUrl ? errorId("websiteUrl") : undefined
            }
          />
          <FieldError id={errorId("websiteUrl")} message={errors.websiteUrl} />
          <p className="hint">Bắt buộc dùng HTTPS, không gồm thông tin đăng nhập.</p>
        </div>

        <div>
          <label htmlFor={fieldId("allowedDomains")} className="label">
            Tên miền được phép <span className="text-coral">*</span>
          </label>
          <textarea
            id={fieldId("allowedDomains")}
            className="textarea font-mono"
            rows={2}
            value={values.allowedDomains}
            onChange={(event) =>
              updateField("allowedDomains", event.target.value)
            }
            placeholder="shopee.vn, s.shopee.vn"
            maxLength={1000}
            autoComplete="off"
            spellCheck={false}
            disabled={pending}
            aria-invalid={errors.allowedDomains ? true : undefined}
            aria-describedby={
              errors.allowedDomains ? errorId("allowedDomains") : undefined
            }
          />
          <FieldError
            id={errorId("allowedDomains")}
            message={errors.allowedDomains}
          />
          <p className="hint">
            Cách nhau bởi dấu phẩy, khoảng trắng hoặc dấu chấm phẩy. Tên miền
            con của tên miền cho phép cũng được chấp nhận, ví dụ
            s.shopee.vn.
          </p>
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
            {pending
              ? "Đang lưu…"
              : isEdit
                ? "Lưu thay đổi"
                : "Tạo nhà cung cấp"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
