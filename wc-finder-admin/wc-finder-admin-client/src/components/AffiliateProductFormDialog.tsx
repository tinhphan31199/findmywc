"use client";

import { useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import FormModal from "./FormModal";
import AffiliateArtworkPicker from "./AffiliateArtworkPicker";
import {
  AFFILIATE_STATUS_OPTIONS,
  EMPTY_AFFILIATE_PRODUCT_FORM,
  affiliateProductToFormValues,
  affiliateStatusLabel,
  validateAffiliateProductForm,
} from "@/lib/affiliate";
import type {
  AffiliateProductFormErrors,
  AffiliateProductFormField,
  AffiliateProductFormValues,
} from "@/lib/affiliate";
import type {
  AffiliateCategory,
  AffiliateProductAdmin,
  AffiliateProvider,
  AffiliateStatus,
} from "@/lib/types";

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

interface FormSectionProps {
  title: string;
  description?: string;
  children: ReactNode;
}

function FormSection({ title, description, children }: FormSectionProps) {
  return (
    <section className="rounded-xl border border-line bg-paper/45 p-4">
      <div className="mb-3">
        <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
        {description ? (
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export interface AffiliateProductFormDialogProps {
  mode: "create" | "edit";
  product?: AffiliateProductAdmin;
  categories: AffiliateCategory[];
  providers: AffiliateProvider[];
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: AffiliateProductFormValues) => void | Promise<void>;
  onClose: () => void;
}

export default function AffiliateProductFormDialog({
  mode,
  product,
  categories,
  providers,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: AffiliateProductFormDialogProps) {
  const [values, setValues] = useState<AffiliateProductFormValues>(() =>
    product
      ? affiliateProductToFormValues(product)
      : {
          ...EMPTY_AFFILIATE_PRODUCT_FORM,
          categoryId: categories[0]?.id ?? "",
          providerId: providers[0]?.id ?? "",
        },
  );
  const [errors, setErrors] = useState<AffiliateProductFormErrors>({});
  const baseId = useId();
  const fieldId = (field: AffiliateProductFormField) => `${baseId}-${field}`;
  const errorId = (field: AffiliateProductFormField) =>
    `${baseId}-${field}-error`;
  const isEdit = mode === "edit";

  const selectedProvider =
    providers.find((provider) => provider.id === values.providerId) ?? null;
  const selectedCategory =
    categories.find((category) => category.id === values.categoryId) ?? null;

  function updateField<K extends AffiliateProductFormField>(
    field: K,
    value: AffiliateProductFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      if (field === "providerId") {
        delete next.affiliateUrl;
      }
      return next;
    });
    onClearError?.();
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const nextErrors = validateAffiliateProductForm(values, selectedProvider);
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
      title={isEdit ? "Sửa sản phẩm tiếp thị" : "Thêm sản phẩm tiếp thị"}
      description="Admin nhập thủ công sản phẩm và liên kết tiếp thị. App chỉ nhận liên kết đã kiểm tra qua endpoint chuyển hướng."
      busy={pending}
      widthClass="w-[min(100%,52rem)]"
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} noValidate className="space-y-5">
        <FormSection title="Thông tin cơ bản">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={fieldId("categoryId")} className="label">
                Danh mục <span className="text-coral">*</span>
              </label>
              <select
                id={fieldId("categoryId")}
                className="select"
                value={values.categoryId}
                onChange={(event) =>
                  updateField("categoryId", event.target.value)
                }
                disabled={pending}
                aria-invalid={errors.categoryId ? true : undefined}
                aria-describedby={
                  errors.categoryId ? errorId("categoryId") : undefined
                }
              >
                <option value="">Chọn danh mục…</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.status === "HIDDEN" ? " (đã ẩn)" : ""}
                  </option>
                ))}
              </select>
              <FieldError id={errorId("categoryId")} message={errors.categoryId} />
              {categories.length === 0 ? (
                <p className="hint">
                  Chưa có danh mục. Hãy tạo danh mục ở tab Danh mục trước.
                </p>
              ) : selectedCategory?.status === "HIDDEN" ? (
                <p className="hint">
                  Danh mục đang ẩn nên sản phẩm sẽ chưa hiển thị trên app.
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor={fieldId("providerId")} className="label">
                Nhà cung cấp <span className="text-coral">*</span>
              </label>
              <select
                id={fieldId("providerId")}
                className="select"
                value={values.providerId}
                onChange={(event) =>
                  updateField("providerId", event.target.value)
                }
                disabled={pending}
                aria-invalid={errors.providerId ? true : undefined}
                aria-describedby={
                  errors.providerId ? errorId("providerId") : undefined
                }
              >
                <option value="">Chọn nhà cung cấp…</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                    {provider.status === "HIDDEN" ? " (đã ẩn)" : ""}
                  </option>
                ))}
              </select>
              <FieldError id={errorId("providerId")} message={errors.providerId} />
              {providers.length === 0 ? (
                <p className="hint">
                  Chưa có nhà cung cấp. Hãy tạo ở tab Nhà cung cấp trước.
                </p>
              ) : selectedProvider?.status === "HIDDEN" ? (
                <p className="hint">
                  Nhà cung cấp đang ẩn nên sản phẩm sẽ chưa hiển thị trên app.
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={fieldId("name")} className="label">
                Tên sản phẩm <span className="text-coral">*</span>
              </label>
              <input
                id={fieldId("name")}
                type="text"
                className="input"
                value={values.name}
                onChange={(event) => updateField("name", event.target.value)}
                placeholder="Ví dụ: Gói khăn ướt du lịch"
                maxLength={200}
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
                maxLength={120}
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

          <div className="mt-4">
            <label htmlFor={fieldId("shortDescription")} className="label">
              Mô tả ngắn <span className="text-coral">*</span>
            </label>
            <textarea
              id={fieldId("shortDescription")}
              className="textarea"
              rows={2}
              value={values.shortDescription}
              onChange={(event) =>
                updateField("shortDescription", event.target.value)
              }
              placeholder="Một câu ngắn hiển thị trên thẻ sản phẩm…"
              maxLength={500}
              disabled={pending}
              aria-invalid={errors.shortDescription ? true : undefined}
              aria-describedby={
                errors.shortDescription
                  ? errorId("shortDescription")
                  : undefined
              }
            />
            <FieldError
              id={errorId("shortDescription")}
              message={errors.shortDescription}
            />
          </div>

          <div className="mt-4">
            <label htmlFor={fieldId("description")} className="label">
              Mô tả chi tiết
            </label>
            <textarea
              id={fieldId("description")}
              className="textarea"
              rows={3}
              value={values.description}
              onChange={(event) =>
                updateField("description", event.target.value)
              }
              placeholder="Thông tin thêm hiển thị ở màn hình chi tiết…"
              maxLength={5000}
              disabled={pending}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={
                errors.description ? errorId("description") : undefined
              }
            />
            <FieldError id={errorId("description")} message={errors.description} />
          </div>
        </FormSection>

        <FormSection
          title="Hình ảnh minh hoạ"
          description="App dùng bộ ảnh minh hoạ Flushy theo ngữ cảnh, không dùng ảnh sản phẩm thật."
        >
          <AffiliateArtworkPicker
            name={fieldId("imageKey")}
            value={values.imageKey}
            onChange={(value) => updateField("imageKey", value)}
            disabled={pending}
            allowAuto
            autoLabel="Dùng ảnh bìa bộ sưu tập"
            autoDescription="Không chọn ảnh riêng; thẻ sản phẩm và màn hình chi tiết sẽ dùng ảnh bìa của bộ sưu tập."
          />
          <FieldError id={errorId("imageKey")} message={errors.imageKey} />

          <div className="mt-4">
            <label htmlFor={fieldId("imageUrl")} className="label">
              URL ảnh tuỳ chỉnh (không bắt buộc)
            </label>
            <input
              id={fieldId("imageUrl")}
              type="text"
              inputMode="url"
              className="input font-mono"
              value={values.imageUrl}
              onChange={(event) => updateField("imageUrl", event.target.value)}
              placeholder="https://…"
              maxLength={2000}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              aria-invalid={errors.imageUrl ? true : undefined}
              aria-describedby={errors.imageUrl ? errorId("imageUrl") : undefined}
            />
            <FieldError id={errorId("imageUrl")} message={errors.imageUrl} />
            <p className="hint">
              Chỉ dùng HTTPS. Để trống để app luôn dùng ảnh minh hoạ Flushy ở
              trên.
            </p>
          </div>
        </FormSection>

        <FormSection
          title="Liên kết & giá"
          description="Liên kết tiếp thị chỉ được lưu và chuyển hướng phía máy chủ, không gửi ra app."
        >
          <div>
            <label htmlFor={fieldId("affiliateUrl")} className="label">
              Liên kết tiếp thị <span className="text-coral">*</span>
            </label>
            <input
              id={fieldId("affiliateUrl")}
              type="text"
              inputMode="url"
              className="input font-mono"
              value={values.affiliateUrl}
              onChange={(event) =>
                updateField("affiliateUrl", event.target.value)
              }
              placeholder={
                selectedProvider
                  ? `https://${selectedProvider.allowedDomains.split(",")[0]?.trim() || "shopee.vn"}/…`
                  : "https://…"
              }
              maxLength={2000}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              aria-invalid={errors.affiliateUrl ? true : undefined}
              aria-describedby={
                errors.affiliateUrl ? errorId("affiliateUrl") : undefined
              }
            />
            <FieldError id={errorId("affiliateUrl")} message={errors.affiliateUrl} />
            <p className="hint">
              {selectedProvider
                ? `Phải dùng HTTPS và thuộc tên miền được phép của ${selectedProvider.name}: ${selectedProvider.allowedDomains}.`
                : "Chọn nhà cung cấp để kiểm tra tên miền liên kết được phép."}
            </p>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor={fieldId("priceOriginal")} className="label">
                Giá gốc (VND)
              </label>
              <input
                id={fieldId("priceOriginal")}
                type="text"
                inputMode="numeric"
                className="input font-mono"
                value={values.priceOriginal}
                onChange={(event) =>
                  updateField("priceOriginal", event.target.value)
                }
                placeholder="Ví dụ: 25.000"
                maxLength={20}
                autoComplete="off"
                disabled={pending}
                aria-invalid={errors.priceOriginal ? true : undefined}
                aria-describedby={
                  errors.priceOriginal ? errorId("priceOriginal") : undefined
                }
              />
              <FieldError
                id={errorId("priceOriginal")}
                message={errors.priceOriginal}
              />
            </div>

            <div>
              <label htmlFor={fieldId("priceSale")} className="label">
                Giá bán (VND)
              </label>
              <input
                id={fieldId("priceSale")}
                type="text"
                inputMode="numeric"
                className="input font-mono"
                value={values.priceSale}
                onChange={(event) =>
                  updateField("priceSale", event.target.value)
                }
                placeholder="Ví dụ: 19.000"
                maxLength={20}
                autoComplete="off"
                disabled={pending}
                aria-invalid={errors.priceSale ? true : undefined}
                aria-describedby={
                  errors.priceSale ? errorId("priceSale") : undefined
                }
              />
              <FieldError id={errorId("priceSale")} message={errors.priceSale} />
            </div>

            <div>
              <label htmlFor={fieldId("commissionRate")} className="label">
                Hoa hồng (%)
              </label>
              <input
                id={fieldId("commissionRate")}
                type="text"
                inputMode="decimal"
                className="input font-mono"
                value={values.commissionRate}
                onChange={(event) =>
                  updateField("commissionRate", event.target.value)
                }
                placeholder="Ví dụ: 8,5"
                maxLength={8}
                autoComplete="off"
                disabled={pending}
                aria-invalid={errors.commissionRate ? true : undefined}
                aria-describedby={
                  errors.commissionRate ? errorId("commissionRate") : undefined
                }
              />
              <FieldError
                id={errorId("commissionRate")}
                message={errors.commissionRate}
              />
            </div>
          </div>
          <p className="hint mt-1.5">
            Giá để trống nếu chưa có; giá bán không được lớn hơn giá gốc. Hoa
            hồng chỉ dùng nội bộ, không hiển thị trên app.
          </p>
        </FormSection>

        <FormSection
          title="Nội dung gợi ý & hiển thị"
          description="“Vì sao Flushy gợi ý” giúp người dùng hiểu lý do sản phẩm xuất hiện trong bộ sưu tập."
        >
          <div>
            <label htmlFor={fieldId("reason")} className="label">
              Vì sao Flushy gợi ý <span className="text-coral">*</span>
            </label>
            <textarea
              id={fieldId("reason")}
              className="textarea"
              rows={2}
              value={values.reason}
              onChange={(event) => updateField("reason", event.target.value)}
              placeholder="Ví dụ: Gọn trong túi áo, đủ dùng cho một ngày đi chơi…"
              maxLength={300}
              disabled={pending}
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={errors.reason ? errorId("reason") : undefined}
            />
            <FieldError id={errorId("reason")} message={errors.reason} />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor={fieldId("ctaLabel")} className="label">
                Nhãn nút CTA
              </label>
              <input
                id={fieldId("ctaLabel")}
                type="text"
                className="input"
                value={values.ctaLabel}
                onChange={(event) => updateField("ctaLabel", event.target.value)}
                placeholder="Xem ưu đãi"
                maxLength={60}
                autoComplete="off"
                disabled={pending}
                aria-invalid={errors.ctaLabel ? true : undefined}
                aria-describedby={
                  errors.ctaLabel ? errorId("ctaLabel") : undefined
                }
              />
              <FieldError id={errorId("ctaLabel")} message={errors.ctaLabel} />
            </div>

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
                aria-describedby={
                  errors.status ? errorId("status") : undefined
                }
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

          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line accent-[var(--teal-600)]"
              checked={values.featured}
              onChange={(event) => updateField("featured", event.target.checked)}
              disabled={pending}
            />
            <span>
              <span className="block text-sm font-semibold text-ink">
                Sản phẩm nổi bật
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                Đưa sản phẩm vào khu vực gợi ý nổi bật đầu màn hình Góc tiện
                ích trên app.
              </span>
            </span>
          </label>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={fieldId("startsAt")} className="label">
                Bắt đầu chiến dịch
              </label>
              <input
                id={fieldId("startsAt")}
                type="datetime-local"
                className="input"
                value={values.startsAt}
                onChange={(event) => updateField("startsAt", event.target.value)}
                disabled={pending}
                aria-invalid={errors.startsAt ? true : undefined}
                aria-describedby={
                  errors.startsAt ? errorId("startsAt") : undefined
                }
              />
              <FieldError id={errorId("startsAt")} message={errors.startsAt} />
            </div>

            <div>
              <label htmlFor={fieldId("endsAt")} className="label">
                Kết thúc chiến dịch
              </label>
              <input
                id={fieldId("endsAt")}
                type="datetime-local"
                className="input"
                value={values.endsAt}
                onChange={(event) => updateField("endsAt", event.target.value)}
                disabled={pending}
                aria-invalid={errors.endsAt ? true : undefined}
                aria-describedby={
                  errors.endsAt ? errorId("endsAt") : undefined
                }
              />
              <FieldError id={errorId("endsAt")} message={errors.endsAt} />
            </div>
          </div>
          <p className="hint mt-1.5">
            Để trống nếu không giới hạn. Giờ nhập theo múi giờ máy của bạn và
            được lưu theo UTC; thời gian kết thúc phải sau thời gian bắt đầu.
          </p>
        </FormSection>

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
                : "Tạo sản phẩm"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
