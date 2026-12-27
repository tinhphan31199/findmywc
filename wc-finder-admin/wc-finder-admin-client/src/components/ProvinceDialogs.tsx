"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";
import FormModal from "./FormModal";
import {
  EMPTY_PROVINCE_FORM,
  EMPTY_WARD_FORM,
  provinceToFormValues,
  validateProvinceForm,
  validateWardForm,
  wardToFormValues,
} from "@/lib/provinces";
import type {
  ProvinceFormErrors,
  ProvinceFormValues,
  WardFormErrors,
  WardFormValues,
} from "@/lib/provinces";
import type { Province, Ward } from "@/lib/types";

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

function ServerError({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <p
      role="alert"
      className="rounded-xl border border-coral/25 bg-coral-soft/50 px-3.5 py-2.5 text-sm leading-relaxed text-[#8f3524]"
    >
      {message}
    </p>
  );
}

export interface ProvinceFormDialogProps {
  mode: "create" | "edit";
  province?: Province;
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: ProvinceFormValues) => void | Promise<void>;
  onClose: () => void;
}

export function ProvinceFormDialog({
  mode,
  province,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: ProvinceFormDialogProps) {
  const [values, setValues] = useState<ProvinceFormValues>(() =>
    province ? provinceToFormValues(province) : EMPTY_PROVINCE_FORM,
  );
  const [errors, setErrors] = useState<ProvinceFormErrors>({});
  const codeId = useId();
  const codeErrorId = useId();
  const nameId = useId();
  const nameErrorId = useId();
  const codenameId = useId();
  const codenameErrorId = useId();
  const divisionTypeId = useId();
  const divisionTypeErrorId = useId();
  const phoneCodeId = useId();
  const phoneCodeErrorId = useId();
  const latitudeId = useId();
  const latitudeErrorId = useId();
  const longitudeId = useId();
  const longitudeErrorId = useId();

  const isEdit = mode === "edit";

  function updateField<K extends keyof ProvinceFormValues>(
    key: K,
    value: ProvinceFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) {
        return current;
      }
      const next = { ...current };
      delete next[key];
      return next;
    });
    onClearError?.();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const nextErrors = validateProvinceForm(values, {
      requireCode: !isEdit,
    });
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    await onSubmit(values);
  }

  return (
    <FormModal
      kicker="Địa bàn hành chính"
      title={isEdit ? "Sửa tỉnh/thành" : "Thêm tỉnh/thành"}
      description={
        isEdit
          ? "Cập nhật tên và thông tin hành chính. Mã tỉnh/thành được giữ cố định."
          : "Tạo tỉnh/thành mới trong danh mục địa bàn dùng cho bộ lọc và tìm kiếm WC."
      }
      busy={pending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={codeId} className="label">
              Mã tỉnh/thành{" "}
              {isEdit ? null : <span className="text-coral">*</span>}
            </label>
            {isEdit ? (
              <>
                <input
                  id={codeId}
                  type="text"
                  className="input font-mono"
                  value={values.code}
                  disabled
                  readOnly
                />
                <p className="hint">
                  Mã tỉnh/thành không thể thay đổi sau khi tạo.
                </p>
              </>
            ) : (
              <>
                <input
                  id={codeId}
                  type="text"
                  inputMode="numeric"
                  className="input font-mono"
                  value={values.code}
                  onChange={(event) => updateField("code", event.target.value)}
                  placeholder="Ví dụ: 79"
                  maxLength={10}
                  autoComplete="off"
                  autoFocus
                  disabled={pending}
                  aria-invalid={errors.code ? true : undefined}
                  aria-describedby={errors.code ? codeErrorId : undefined}
                />
                <FieldError id={codeErrorId} message={errors.code} />
              </>
            )}
          </div>

          <div>
            <label htmlFor={nameId} className="label">
              Tên tỉnh/thành <span className="text-coral">*</span>
            </label>
            <input
              id={nameId}
              type="text"
              className="input"
              value={values.name}
              onChange={(event) => updateField("name", event.target.value)}
              placeholder="Ví dụ: Thành phố Hà Nội"
              maxLength={255}
              autoComplete="off"
              autoFocus={isEdit}
              disabled={pending}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? nameErrorId : undefined}
            />
            <FieldError id={nameErrorId} message={errors.name} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={codenameId} className="label">
              Codename
            </label>
            <input
              id={codenameId}
              type="text"
              className="input font-mono text-xs"
              value={values.codename}
              onChange={(event) =>
                updateField("codename", event.target.value)
              }
              placeholder="ha_noi"
              maxLength={255}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              aria-invalid={errors.codename ? true : undefined}
              aria-describedby={errors.codename ? codenameErrorId : undefined}
            />
            <FieldError id={codenameErrorId} message={errors.codename} />
          </div>

          <div>
            <label htmlFor={divisionTypeId} className="label">
              Loại đơn vị hành chính
            </label>
            <input
              id={divisionTypeId}
              type="text"
              className="input"
              value={values.divisionType}
              onChange={(event) =>
                updateField("divisionType", event.target.value)
              }
              placeholder="Ví dụ: Thành phố trung ương"
              maxLength={100}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.divisionType ? true : undefined}
              aria-describedby={
                errors.divisionType ? divisionTypeErrorId : undefined
              }
            />
            <FieldError
              id={divisionTypeErrorId}
              message={errors.divisionType}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={phoneCodeId} className="label">
              Mã điện thoại
            </label>
            <input
              id={phoneCodeId}
              type="text"
              inputMode="numeric"
              className="input font-mono"
              value={values.phoneCode}
              onChange={(event) =>
                updateField("phoneCode", event.target.value)
              }
              placeholder="Ví dụ: 24"
              maxLength={10}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.phoneCode ? true : undefined}
              aria-describedby={
                errors.phoneCode ? phoneCodeErrorId : undefined
              }
            />
            <FieldError id={phoneCodeErrorId} message={errors.phoneCode} />
          </div>

          <div>
            <label htmlFor={latitudeId} className="label">
              Vĩ độ
            </label>
            <input
              id={latitudeId}
              type="text"
              inputMode="decimal"
              className="input font-mono"
              value={values.latitude}
              onChange={(event) => updateField("latitude", event.target.value)}
              placeholder="21.0285"
              maxLength={20}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.latitude ? true : undefined}
              aria-describedby={errors.latitude ? latitudeErrorId : undefined}
            />
            <FieldError id={latitudeErrorId} message={errors.latitude} />
          </div>

          <div>
            <label htmlFor={longitudeId} className="label">
              Kinh độ
            </label>
            <input
              id={longitudeId}
              type="text"
              inputMode="decimal"
              className="input font-mono"
              value={values.longitude}
              onChange={(event) =>
                updateField("longitude", event.target.value)
              }
              placeholder="105.8542"
              maxLength={20}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.longitude ? true : undefined}
              aria-describedby={
                errors.longitude ? longitudeErrorId : undefined
              }
            />
            <FieldError id={longitudeErrorId} message={errors.longitude} />
          </div>
        </div>
        <p className="hint">
          Các trường để trống sẽ được lưu là không có. Toạ độ dùng để định vị
          khu vực trên bản đồ.
        </p>

        <ServerError message={error} />

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={pending}
          >
            Huỷ
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={pending}
          >
            {pending ? <Spinner /> : null}
            {pending
              ? "Đang lưu…"
              : isEdit
                ? "Lưu thay đổi"
                : "Tạo tỉnh/thành"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}

export interface WardFormDialogProps {
  mode: "create" | "edit";
  provinceName: string;
  ward?: Ward;
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: WardFormValues) => void | Promise<void>;
  onClose: () => void;
}

export function WardFormDialog({
  mode,
  provinceName,
  ward,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: WardFormDialogProps) {
  const [values, setValues] = useState<WardFormValues>(() =>
    ward ? wardToFormValues(ward) : EMPTY_WARD_FORM,
  );
  const [errors, setErrors] = useState<WardFormErrors>({});
  const codeId = useId();
  const codeErrorId = useId();
  const nameId = useId();
  const nameErrorId = useId();
  const codenameId = useId();
  const codenameErrorId = useId();
  const divisionTypeId = useId();
  const divisionTypeErrorId = useId();
  const latitudeId = useId();
  const latitudeErrorId = useId();
  const longitudeId = useId();
  const longitudeErrorId = useId();

  const isEdit = mode === "edit";

  function updateField<K extends keyof WardFormValues>(
    key: K,
    value: WardFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) {
        return current;
      }
      const next = { ...current };
      delete next[key];
      return next;
    });
    onClearError?.();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const nextErrors = validateWardForm(values, { requireCode: !isEdit });
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    await onSubmit(values);
  }

  return (
    <FormModal
      kicker="Phường/xã"
      title={isEdit ? "Sửa phường/xã" : "Thêm phường/xã"}
      description={
        <>
          Thuộc <span className="font-semibold text-ink-soft">{provinceName}</span>
          {isEdit
            ? ". Cập nhật thông tin hành chính; mã phường/xã được giữ cố định."
            : "."}
        </>
      }
      busy={pending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={codeId} className="label">
              Mã phường/xã{" "}
              {isEdit ? null : <span className="text-coral">*</span>}
            </label>
            {isEdit ? (
              <>
                <input
                  id={codeId}
                  type="text"
                  className="input font-mono"
                  value={values.code}
                  disabled
                  readOnly
                />
                <p className="hint">
                  Mã phường/xã không thể thay đổi sau khi tạo.
                </p>
              </>
            ) : (
              <>
                <input
                  id={codeId}
                  type="text"
                  inputMode="numeric"
                  className="input font-mono"
                  value={values.code}
                  onChange={(event) => updateField("code", event.target.value)}
                  placeholder="Ví dụ: 26734"
                  maxLength={10}
                  autoComplete="off"
                  autoFocus
                  disabled={pending}
                  aria-invalid={errors.code ? true : undefined}
                  aria-describedby={errors.code ? codeErrorId : undefined}
                />
                <FieldError id={codeErrorId} message={errors.code} />
              </>
            )}
          </div>

          <div>
            <label htmlFor={nameId} className="label">
              Tên phường/xã <span className="text-coral">*</span>
            </label>
            <input
              id={nameId}
              type="text"
              className="input"
              value={values.name}
              onChange={(event) => updateField("name", event.target.value)}
              placeholder="Ví dụ: Phường Bến Nghé"
              maxLength={255}
              autoComplete="off"
              autoFocus={isEdit}
              disabled={pending}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? nameErrorId : undefined}
            />
            <FieldError id={nameErrorId} message={errors.name} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={codenameId} className="label">
              Codename
            </label>
            <input
              id={codenameId}
              type="text"
              className="input font-mono text-xs"
              value={values.codename}
              onChange={(event) =>
                updateField("codename", event.target.value)
              }
              placeholder="ben_nghe"
              maxLength={255}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              aria-invalid={errors.codename ? true : undefined}
              aria-describedby={errors.codename ? codenameErrorId : undefined}
            />
            <FieldError id={codenameErrorId} message={errors.codename} />
          </div>

          <div>
            <label htmlFor={divisionTypeId} className="label">
              Loại đơn vị hành chính
            </label>
            <input
              id={divisionTypeId}
              type="text"
              className="input"
              value={values.divisionType}
              onChange={(event) =>
                updateField("divisionType", event.target.value)
              }
              placeholder="Ví dụ: Phường"
              maxLength={100}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.divisionType ? true : undefined}
              aria-describedby={
                errors.divisionType ? divisionTypeErrorId : undefined
              }
            />
            <FieldError
              id={divisionTypeErrorId}
              message={errors.divisionType}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={latitudeId} className="label">
              Vĩ độ
            </label>
            <input
              id={latitudeId}
              type="text"
              inputMode="decimal"
              className="input font-mono"
              value={values.latitude}
              onChange={(event) => updateField("latitude", event.target.value)}
              placeholder="10.776"
              maxLength={20}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.latitude ? true : undefined}
              aria-describedby={errors.latitude ? latitudeErrorId : undefined}
            />
            <FieldError id={latitudeErrorId} message={errors.latitude} />
          </div>

          <div>
            <label htmlFor={longitudeId} className="label">
              Kinh độ
            </label>
            <input
              id={longitudeId}
              type="text"
              inputMode="decimal"
              className="input font-mono"
              value={values.longitude}
              onChange={(event) =>
                updateField("longitude", event.target.value)
              }
              placeholder="106.703"
              maxLength={20}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.longitude ? true : undefined}
              aria-describedby={
                errors.longitude ? longitudeErrorId : undefined
              }
            />
            <FieldError id={longitudeErrorId} message={errors.longitude} />
          </div>
        </div>
        <p className="hint">
          Các trường để trống sẽ được lưu là không có. Toạ độ không bắt buộc.
        </p>

        <ServerError message={error} />

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={pending}
          >
            Huỷ
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={pending}
          >
            {pending ? <Spinner /> : null}
            {pending
              ? "Đang lưu…"
              : isEdit
                ? "Lưu thay đổi"
                : "Tạo phường/xã"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
