"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";
import FormModal from "./FormModal";
import MapPicker from "./MapPicker";
import { IconMapPin } from "./icons";
import { parkingKindLabel, parkingStatusLabel } from "@/lib/format";
import {
  EMPTY_PARKING_FORM,
  parkingToFormValues,
  validateParkingForm,
} from "@/lib/parkings";
import type {
  ParkingBooleanFormValue,
  ParkingFormErrors,
  ParkingFormField,
  ParkingFormValues,
} from "@/lib/parkings";
import type { Parking, ParkingKind, ParkingStatus } from "@/lib/types";

const KIND_OPTIONS: ParkingKind[] = ["motorbike", "car", "mixed"];
const STATUS_OPTIONS: ParkingStatus[] = ["ACTIVE", "HIDDEN"];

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

function parseCoordinateInput(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

interface TriStateSelectProps {
  id: string;
  label: string;
  value: ParkingBooleanFormValue;
  onChange: (value: ParkingBooleanFormValue) => void;
  disabled?: boolean;
  trueLabel: string;
  falseLabel: string;
}

function TriStateSelect({
  id,
  label,
  value,
  onChange,
  disabled = false,
  trueLabel,
  falseLabel,
}: TriStateSelectProps) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <select
        id={id}
        className="select"
        value={value}
        onChange={(event) =>
          onChange(event.target.value as ParkingBooleanFormValue)
        }
        disabled={disabled}
      >
        <option value="">Chưa rõ</option>
        <option value="true">{trueLabel}</option>
        <option value="false">{falseLabel}</option>
      </select>
    </div>
  );
}

export interface ParkingFormDialogProps {
  mode: "create" | "edit";
  parking?: Parking;
  pending: boolean;
  error: string | null;
  onClearError?: () => void;
  onSubmit: (values: ParkingFormValues) => void | Promise<void>;
  onClose: () => void;
}

export default function ParkingFormDialog({
  mode,
  parking,
  pending,
  error,
  onClearError,
  onSubmit,
  onClose,
}: ParkingFormDialogProps) {
  const [values, setValues] = useState<ParkingFormValues>(() =>
    parking
      ? parkingToFormValues(parking)
      : { ...EMPTY_PARKING_FORM },
  );
  const [errors, setErrors] = useState<ParkingFormErrors>({});

  const nameId = useId();
  const nameErrorId = useId();
  const addressId = useId();
  const addressErrorId = useId();
  const kindId = useId();
  const kindErrorId = useId();
  const statusId = useId();
  const statusErrorId = useId();
  const capacityId = useId();
  const capacityErrorId = useId();
  const feeId = useId();
  const coveredId = useId();
  const latitudeId = useId();
  const latitudeErrorId = useId();
  const longitudeId = useId();
  const longitudeErrorId = useId();
  const sourceId = useId();
  const sourceErrorId = useId();
  const sourceExternalId = useId();
  const sourceExternalErrorId = useId();

  const isEdit = mode === "edit";

  function updateField<K extends ParkingFormField>(
    field: K,
    value: ParkingFormValues[K],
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

  function handleMapPick(latitude: number, longitude: number) {
    updateField("latitude", latitude.toFixed(6));
    updateField("longitude", longitude.toFixed(6));
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const nextErrors = validateParkingForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    await onSubmit(values);
  }

  const mapLatitude = parseCoordinateInput(values.latitude);
  const mapLongitude = parseCoordinateInput(values.longitude);

  return (
    <FormModal
      kicker="Bãi đỗ xe"
      title={isEdit ? "Sửa bãi đỗ xe" : "Thêm bãi đỗ xe"}
      description={
        isEdit
          ? "Cập nhật thông tin bãi đỗ xe dùng cho gợi ý điểm đỗ khi tìm đường."
          : "Tạo bãi đỗ xe mới dùng cho gợi ý điểm đỗ khi tìm đường."
      }
      busy={pending}
      widthClass="w-[min(100%,52rem)]"
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} noValidate className="space-y-5">
        <div>
          <label htmlFor={nameId} className="label">
            Tên bãi đỗ xe <span className="text-coral">*</span>
          </label>
          <input
            id={nameId}
            type="text"
            className="input"
            value={values.name}
            onChange={(event) => updateField("name", event.target.value)}
            placeholder="Ví dụ: Bãi đỗ Chợ Bến Thành"
            maxLength={255}
            autoComplete="off"
            disabled={pending}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? nameErrorId : undefined}
          />
          <FieldError id={nameErrorId} message={errors.name} />
        </div>

        <div>
          <label htmlFor={addressId} className="label">
            Địa chỉ
          </label>
          <textarea
            id={addressId}
            className="textarea"
            rows={2}
            value={values.address}
            onChange={(event) => updateField("address", event.target.value)}
            placeholder="Số nhà, đường, phường/xã, quận/huyện…"
            maxLength={2000}
            disabled={pending}
            aria-invalid={errors.address ? true : undefined}
            aria-describedby={errors.address ? addressErrorId : undefined}
          />
          <FieldError id={addressErrorId} message={errors.address} />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={kindId} className="label">
              Loại bãi đỗ
            </label>
            <select
              id={kindId}
              className="select"
              value={values.kind}
              onChange={(event) =>
                updateField("kind", event.target.value as ParkingKind)
              }
              disabled={pending}
              aria-invalid={errors.kind ? true : undefined}
              aria-describedby={errors.kind ? kindErrorId : undefined}
            >
              {KIND_OPTIONS.map((kind) => (
                <option key={kind} value={kind}>
                  {parkingKindLabel(kind)}
                </option>
              ))}
            </select>
            <FieldError id={kindErrorId} message={errors.kind} />
          </div>

          <div>
            <label htmlFor={statusId} className="label">
              Trạng thái
            </label>
            <select
              id={statusId}
              className="select"
              value={values.status}
              onChange={(event) =>
                updateField("status", event.target.value as ParkingStatus)
              }
              disabled={pending}
              aria-invalid={errors.status ? true : undefined}
              aria-describedby={errors.status ? statusErrorId : undefined}
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {parkingStatusLabel(status)}
                </option>
              ))}
            </select>
            <FieldError id={statusErrorId} message={errors.status} />
          </div>

          <div>
            <label htmlFor={capacityId} className="label">
              Sức chứa (xe)
            </label>
            <input
              id={capacityId}
              type="text"
              inputMode="numeric"
              className="input font-mono"
              value={values.capacity}
              onChange={(event) =>
                updateField("capacity", event.target.value)
              }
              placeholder="Ví dụ: 120"
              maxLength={6}
              autoComplete="off"
              disabled={pending}
              aria-invalid={errors.capacity ? true : undefined}
              aria-describedby={errors.capacity ? capacityErrorId : undefined}
            />
            <FieldError id={capacityErrorId} message={errors.capacity} />
            {!errors.capacity ? (
              <p className="hint">Để trống nếu chưa rõ, tối đa 100.000.</p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <TriStateSelect
            id={feeId}
            label="Phí đỗ xe"
            value={values.fee}
            onChange={(value) => updateField("fee", value)}
            disabled={pending}
            trueLabel="Có phí"
            falseLabel="Miễn phí"
          />
          <TriStateSelect
            id={coveredId}
            label="Mái che"
            value={values.covered}
            onChange={(value) => updateField("covered", value)}
            disabled={pending}
            trueLabel="Có mái che"
            falseLabel="Không mái che"
          />
        </div>

        <fieldset className="rounded-xl border border-line bg-surface p-4">
          <legend className="sr-only">Vị trí bãi đỗ xe</legend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IconMapPin className="h-4 w-4 text-brand-700" aria-hidden="true" />
              <span className="font-display text-sm font-semibold text-ink">
                Vị trí bãi đỗ xe
              </span>
            </div>
            <span className="hidden items-center gap-1.5 text-xs text-muted sm:inline-flex">
              Nhấp bản đồ hoặc kéo ghim
            </span>
          </div>
          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
            <div className="min-w-0">
              <MapPicker
                latitude={mapLatitude}
                longitude={mapLongitude}
                onPick={handleMapPick}
                disabled={pending}
                ariaLabel="Bản đồ chọn vị trí bãi đỗ xe. Nhấp vào bản đồ hoặc kéo ghim để chọn tọa độ."
              />
              <p className="hint mt-2">
                Nhấp vào bản đồ hoặc kéo ghim để đặt vị trí. Bản đồ không chiếm
                cuộn chuột để tránh nhảy trang khi cuộn biểu mẫu.
              </p>
            </div>
            <div className="grid content-start gap-4">
              <div>
                <label htmlFor={latitudeId} className="label">
                  Vĩ độ <span className="text-coral">*</span>
                </label>
                <input
                  id={latitudeId}
                  type="text"
                  inputMode="decimal"
                  className="input font-mono"
                  value={values.latitude}
                  onChange={(event) =>
                    updateField("latitude", event.target.value)
                  }
                  placeholder="10.7725"
                  maxLength={20}
                  autoComplete="off"
                  disabled={pending}
                  aria-invalid={errors.latitude ? true : undefined}
                  aria-describedby={
                    errors.latitude ? latitudeErrorId : undefined
                  }
                />
                <FieldError id={latitudeErrorId} message={errors.latitude} />
              </div>
              <div>
                <label htmlFor={longitudeId} className="label">
                  Kinh độ <span className="text-coral">*</span>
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
                  placeholder="106.698"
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
          </div>
        </fieldset>

        <div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={sourceId} className="label">
                Nguồn
              </label>
              <input
                id={sourceId}
                type="text"
                className="input"
                value={values.source}
                onChange={(event) => updateField("source", event.target.value)}
                placeholder="COMMUNITY"
                maxLength={50}
                autoComplete="off"
                spellCheck={false}
                disabled={pending}
                aria-invalid={errors.source ? true : undefined}
                aria-describedby={errors.source ? sourceErrorId : undefined}
              />
              <FieldError id={sourceErrorId} message={errors.source} />
            </div>

            <div>
              <label htmlFor={sourceExternalId} className="label">
                Mã nguồn
              </label>
              <input
                id={sourceExternalId}
                type="text"
                className="input font-mono"
                value={values.sourceId}
                onChange={(event) =>
                  updateField("sourceId", event.target.value)
                }
                placeholder="Ví dụ: way/123"
                maxLength={255}
                autoComplete="off"
                spellCheck={false}
                disabled={pending}
                aria-invalid={errors.sourceId ? true : undefined}
                aria-describedby={
                  errors.sourceId ? sourceExternalErrorId : undefined
                }
              />
              <FieldError
                id={sourceExternalErrorId}
                message={errors.sourceId}
              />
            </div>
          </div>
          <p className="hint">
            Nguồn mặc định là COMMUNITY. Khi sửa, để trống nguồn để giữ nguyên
            giá trị hiện tại.
          </p>
        </div>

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
                : "Tạo bãi đỗ xe"}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
