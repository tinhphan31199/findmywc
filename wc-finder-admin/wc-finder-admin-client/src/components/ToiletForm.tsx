"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import MapPicker from "./MapPicker";
import {
  ToiletStatusBadge,
  VerificationStatusBadge,
} from "./StatusBadge";
import {
  IconAlert,
  IconCheck,
  IconMapPin,
  IconRefresh,
} from "./icons";
import { adminFetch, errorMessage } from "@/lib/client";
import {
  genderLabel,
  toiletStatusLabel,
  toiletTypeLabel,
  verificationStatusLabel,
} from "@/lib/format";
import {
  createEmptyToiletFormValues,
  toiletFormToPayload,
  toiletFormValuesFromDetail,
  validateToiletForm,
} from "@/lib/toilet-form";
import type {
  BooleanFormValue,
  ToiletFormErrors,
  ToiletFormField,
  ToiletFormValues,
} from "@/lib/toilet-form";
import type {
  Gender,
  ToiletDetail,
  ToiletStatus,
  ToiletType,
  ToiletWritePayload,
  VerificationStatus,
} from "@/lib/types";

const TOILET_TYPES: ToiletType[] = [
  "PUBLIC",
  "MALL",
  "RESTAURANT",
  "CAFE",
  "CONVENIENCE_STORE",
  "GAS_STATION",
  "TRANSPORT",
  "PARK",
  "HOSPITAL",
  "OTHER",
];
const GENDERS: Gender[] = ["MALE", "FEMALE", "UNISEX"];
const TOILET_STATUSES: ToiletStatus[] = ["ACTIVE", "HIDDEN"];
const VERIFICATION_STATUSES: VerificationStatus[] = [
  "UNVERIFIED",
  "COMMUNITY_VERIFIED",
  "ADMIN_VERIFIED",
  "REPORTED",
  "CLOSED",
];

const FIELD_IDS: Record<ToiletFormField, string> = {
  name: "toilet-name",
  address: "toilet-address",
  ward: "toilet-ward",
  landmarks: "toilet-landmarks",
  latitude: "toilet-latitude",
  longitude: "toilet-longitude",
  content: "toilet-content",
  toiletType: "toilet-type",
  gender: "toilet-gender",
  isFree: "toilet-is-free",
  isOpen24h: "toilet-is-open-24h",
  openingHours: "toilet-opening-hours",
  openingTime: "toilet-opening-time",
  closingTime: "toilet-closing-time",
  wheelchair: "toilet-wheelchair",
  babyChanging: "toilet-baby-changing",
  bidet: "toilet-bidet",
  shower: "toilet-shower",
  hasParking: "toilet-has-parking",
  source: "toilet-source",
  sourceId: "toilet-source-id",
  status: "toilet-status",
  verificationStatus: "toilet-verification-status",
  rating: "toilet-rating",
  cleanlinessScore: "toilet-cleanliness",
  reviewCount: "toilet-review-count",
};

const FIELD_ORDER: ToiletFormField[] = [
  "name",
  "address",
  "ward",
  "landmarks",
  "latitude",
  "longitude",
  "toiletType",
  "gender",
  "content",
  "isOpen24h",
  "isFree",
  "openingHours",
  "openingTime",
  "closingTime",
  "wheelchair",
  "babyChanging",
  "bidet",
  "shower",
  "hasParking",
  "source",
  "sourceId",
  "status",
  "verificationStatus",
  "rating",
  "cleanlinessScore",
  "reviewCount",
];

const FACILITY_FIELDS: Array<{
  field: "wheelchair" | "babyChanging" | "bidet" | "shower" | "hasParking";
  label: string;
  hint: string;
}> = [
  {
    field: "wheelchair",
    label: "Lối vào xe lăn",
    hint: "Có đường dẫn và buồng WC tiếp cận xe lăn.",
  },
  {
    field: "babyChanging",
    label: "Bàn thay tã",
    hint: "Có bàn thay tã cho em bé.",
  },
  {
    field: "bidet",
    label: "Vòi xịt",
    hint: "Có vòi xịt / bidet.",
  },
  {
    field: "shower",
    label: "Phòng tắm",
    hint: "Có khu vực tắm.",
  },
  {
    field: "hasParking",
    label: "Có thể gửi xe",
    hint: "Có chỗ gửi/đỗ xe máy hoặc ô tô tại hoặc gần WC.",
  },
];

function valuesFromProps(
  mode: "create" | "edit",
  initial?: ToiletDetail,
): ToiletFormValues {
  if (mode === "edit" && initial) {
    return toiletFormValuesFromDetail(initial);
  }
  return createEmptyToiletFormValues();
}

function parseCoordinateInput(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function FieldError({
  id,
  message,
}: {
  id: string;
  message?: string;
}) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} className="field-error">
      {message}
    </p>
  );
}

interface TriStateSelectProps {
  id: string;
  label: string;
  value: BooleanFormValue;
  onChange: (value: BooleanFormValue) => void;
  disabled?: boolean;
  trueLabel?: string;
  falseLabel?: string;
  hint?: string;
}

function TriStateSelect({
  id,
  label,
  value,
  onChange,
  disabled = false,
  trueLabel = "Có",
  falseLabel = "Không",
  hint,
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
        onChange={(event) => onChange(event.target.value as BooleanFormValue)}
        disabled={disabled}
      >
        <option value="">Chưa rõ</option>
        <option value="true">{trueLabel}</option>
        <option value="false">{falseLabel}</option>
      </select>
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export interface ToiletFormProps {
  mode: "create" | "edit";
  initial?: ToiletDetail;
  cancelHref?: string;
  onSaved: (toilet: ToiletDetail) => void | Promise<void>;
}

export default function ToiletForm({
  mode,
  initial,
  cancelHref,
  onSaved,
}: ToiletFormProps) {
  const [values, setValues] = useState<ToiletFormValues>(() =>
    valuesFromProps(mode, initial),
  );
  const [dirtyFields, setDirtyFields] = useState<Set<ToiletFormField>>(
    () => new Set(),
  );
  const [syncedInitial, setSyncedInitial] = useState<ToiletDetail | undefined>(
    initial,
  );
  const [errors, setErrors] = useState<ToiletFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const baseline = useMemo(
    () => valuesFromProps(mode, initial),
    [mode, initial],
  );

  if (mode === "edit" && initial !== syncedInitial) {
    setSyncedInitial(initial);
    setValues((current) => {
      let changed = false;
      const next: ToiletFormValues = { ...current };
      for (const field of Object.keys(baseline) as ToiletFormField[]) {
        if (!dirtyFields.has(field) && next[field] !== baseline[field]) {
          (next as unknown as Record<ToiletFormField, string>)[field] =
            baseline[field];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }

  function updateField<K extends ToiletFormField>(
    field: K,
    value: ToiletFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setDirtyFields((current) => {
      if (current.has(field)) {
        return current;
      }
      const next = new Set(current);
      next.add(field);
      return next;
    });
    if (errors[field]) {
      setErrors((current) => {
        if (!current[field]) {
          return current;
        }
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
    if (formError) {
      setFormError(null);
    }
  }

  function handleMapPick(latitude: number, longitude: number) {
    updateField("latitude", latitude.toFixed(6));
    updateField("longitude", longitude.toFixed(6));
  }

  function handleReset() {
    if (pending) {
      return;
    }
    setValues(valuesFromProps(mode, initial));
    setDirtyFields(new Set());
    setErrors({});
    setFormError(null);
  }

  const isDirty = dirtyFields.size > 0;
  const mapLatitude = parseCoordinateInput(values.latitude);
  const mapLongitude = parseCoordinateInput(values.longitude);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (mode === "edit" && !isDirty) {
      return;
    }
    setFormError(null);
    const nextErrors = validateToiletForm(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstField = FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstField) {
        const element = document.getElementById(FIELD_IDS[firstField]);
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "center" });
          if (element instanceof HTMLElement) {
            element.focus({ preventScroll: true });
          }
        }
      }
      return;
    }
    setErrors({});
    setPending(true);

    const payload: ToiletWritePayload = toiletFormToPayload(values);
    let saved: ToiletDetail;
    try {
      saved =
        mode === "edit" && initial
          ? await adminFetch<ToiletDetail>(
              `/api/admin/toilets/${initial.id}`,
              { method: "PUT", body: payload },
            )
          : await adminFetch<ToiletDetail>("/api/admin/toilets", {
              method: "POST",
              body: payload,
            });
    } catch (cause) {
      setFormError(
        errorMessage(
          cause,
          mode === "edit"
            ? "Không thể lưu thay đổi. Vui lòng thử lại."
            : "Không thể tạo WC. Vui lòng thử lại.",
        ),
      );
      setPending(false);
      return;
    }

    setValues(toiletFormValuesFromDetail(saved));
    setDirtyFields(new Set());
    setErrors({});
    setPending(false);

    try {
      await onSaved(saved);
    } catch (cause) {
      setFormError(
        errorMessage(
          cause,
          "WC đã được lưu nhưng không thể làm mới dữ liệu hiển thị.",
        ),
      );
    }
  }

  return (
    <form
      ref={formRef}
      id="toilet-form"
      onSubmit={handleSubmit}
      noValidate
      className="mt-6 scroll-mt-24 space-y-5"
    >
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <legend className="sr-only">Thông tin WC</legend>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="page-kicker">Hồ sơ</p>
              <h2 className="panel-title mt-1">Thông tin cơ bản</h2>
            </div>
            <span className="hidden items-center gap-1.5 text-xs text-muted sm:inline-flex">
              <IconMapPin className="h-3.5 w-3.5" />
              Định vị bằng bản đồ OSM
            </span>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="toilet-name" className="label">
                Tên WC
              </label>
              <input
                id="toilet-name"
                type="text"
                className="input"
                placeholder="VD: WC công cộng Bến Thành"
                value={values.name}
                onChange={(event) => updateField("name", event.target.value)}
                maxLength={255}
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "toilet-name-error" : undefined}
                disabled={pending}
                autoComplete="off"
              />
              <FieldError id="toilet-name-error" message={errors.name} />
              <p className="hint">
                Tên gợi nhớ hiển thị trên bản đồ và trang chi tiết. Có thể để
                trống nếu chưa xác định.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="toilet-address" className="label">
                Địa chỉ
              </label>
              <input
                id="toilet-address"
                type="text"
                className="input"
                placeholder="Số nhà, đường, phường, quận…"
                value={values.address}
                onChange={(event) => updateField("address", event.target.value)}
                maxLength={2000}
                aria-invalid={errors.address ? true : undefined}
                aria-describedby={
                  errors.address ? "toilet-address-error" : undefined
                }
                disabled={pending}
                autoComplete="off"
              />
              <FieldError id="toilet-address-error" message={errors.address} />
            </div>

            <div>
              <label htmlFor="toilet-ward" className="label">
                Phường / xã
              </label>
              <input
                id="toilet-ward"
                type="text"
                className="input"
                placeholder="VD: Phường Bến Nghé"
                value={values.ward}
                onChange={(event) => updateField("ward", event.target.value)}
                maxLength={255}
                aria-invalid={errors.ward ? true : undefined}
                aria-describedby={
                  errors.ward ? "toilet-ward-error" : undefined
                }
                disabled={pending}
                autoComplete="off"
              />
              <FieldError id="toilet-ward-error" message={errors.ward} />
              <p className="hint">
                Giúp tìm WC theo khu vực hành chính và gợi ý quanh vị trí.
              </p>
            </div>

            <div>
              <label htmlFor="toilet-landmarks" className="label">
                Địa danh nổi tiếng
              </label>
              <input
                id="toilet-landmarks"
                type="text"
                className="input"
                placeholder="VD: Công viên Tao Đàn, Chợ Bến Thành"
                value={values.landmarks}
                onChange={(event) =>
                  updateField("landmarks", event.target.value)
                }
                maxLength={2000}
                aria-invalid={errors.landmarks ? true : undefined}
                aria-describedby={
                  errors.landmarks ? "toilet-landmarks-error" : undefined
                }
                disabled={pending}
                autoComplete="off"
              />
              <FieldError
                id="toilet-landmarks-error"
                message={errors.landmarks}
              />
              <p className="hint">
                Các địa danh quanh WC, cách nhau bằng dấu phẩy.
              </p>
            </div>

            <div>
              <label htmlFor="toilet-type" className="label">
                Loại WC
              </label>
              <select
                id="toilet-type"
                className="select"
                value={values.toiletType}
                onChange={(event) =>
                  updateField(
                    "toiletType",
                    event.target.value as ToiletFormValues["toiletType"],
                  )
                }
                aria-invalid={errors.toiletType ? true : undefined}
                aria-describedby={
                  errors.toiletType ? "toilet-type-error" : undefined
                }
                disabled={pending}
              >
                <option value="">Chưa phân loại</option>
                {TOILET_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {toiletTypeLabel(value)}
                  </option>
                ))}
              </select>
              <FieldError id="toilet-type-error" message={errors.toiletType} />
            </div>

            <div>
              <label htmlFor="toilet-gender" className="label">
                Giới tính / đối tượng sử dụng
              </label>
              <select
                id="toilet-gender"
                className="select"
                value={values.gender}
                onChange={(event) =>
                  updateField(
                    "gender",
                    event.target.value as ToiletFormValues["gender"],
                  )
                }
                aria-invalid={errors.gender ? true : undefined}
                aria-describedby={
                  errors.gender ? "toilet-gender-error" : undefined
                }
                disabled={pending}
              >
                <option value="">Không chỉ định</option>
                {GENDERS.map((value) => (
                  <option key={value} value={value}>
                    {genderLabel(value)}
                  </option>
                ))}
              </select>
              <FieldError id="toilet-gender-error" message={errors.gender} />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="toilet-content" className="label">
                Mô tả
              </label>
              <textarea
                id="toilet-content"
                rows={4}
                className="textarea"
                placeholder="Mô tả vị trí, lối vào, lưu ý khi sử dụng…"
                value={values.content}
                onChange={(event) => updateField("content", event.target.value)}
                maxLength={5000}
                aria-invalid={errors.content ? true : undefined}
                aria-describedby={
                  errors.content ? "toilet-content-error" : undefined
                }
                disabled={pending}
              />
              <FieldError id="toilet-content-error" message={errors.content} />
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="page-kicker">Vị trí</p>
              <h2 className="panel-title mt-1">Tọa độ & bản đồ</h2>
            </div>
            <span className="hidden items-center gap-1.5 text-xs text-muted sm:inline-flex">
              <IconMapPin className="h-3.5 w-3.5" />
              Nhấp bản đồ hoặc kéo ghim
            </span>
          </div>
          <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
            <div className="min-w-0">
              <MapPicker
                latitude={mapLatitude}
                longitude={mapLongitude}
                onPick={handleMapPick}
                disabled={pending}
              />
              <p className="hint mt-2">
                Nhấp vào bản đồ hoặc kéo ghim để đặt vị trí. Bản đồ không chiếm
                cuộn chuột để tránh nhảy trang khi cuộn biểu mẫu.
              </p>
            </div>
            <div className="grid content-start gap-4">
              <div>
                <label htmlFor="toilet-latitude" className="label">
                  Vĩ độ{" "}
                  <span aria-hidden="true" className="text-coral">
                    *
                  </span>{" "}
                  <span className="font-normal text-muted">(latitude)</span>
                </label>
                <input
                  id="toilet-latitude"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  className="input font-mono text-xs"
                  placeholder="10.776900"
                  value={values.latitude}
                  onChange={(event) =>
                    updateField(
                      "latitude",
                      event.target.value.replace(",", "."),
                    )
                  }
                  aria-invalid={errors.latitude ? true : undefined}
                  aria-describedby={
                    errors.latitude ? "toilet-latitude-error" : undefined
                  }
                  disabled={pending}
                />
                <FieldError
                  id="toilet-latitude-error"
                  message={errors.latitude}
                />
              </div>
              <div>
                <label htmlFor="toilet-longitude" className="label">
                  Kinh độ{" "}
                  <span aria-hidden="true" className="text-coral">
                    *
                  </span>{" "}
                  <span className="font-normal text-muted">(longitude)</span>
                </label>
                <input
                  id="toilet-longitude"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  className="input font-mono text-xs"
                  placeholder="106.700900"
                  value={values.longitude}
                  onChange={(event) =>
                    updateField(
                      "longitude",
                      event.target.value.replace(",", "."),
                    )
                  }
                  aria-invalid={errors.longitude ? true : undefined}
                  aria-describedby={
                    errors.longitude ? "toilet-longitude-error" : undefined
                  }
                  disabled={pending}
                />
                <FieldError
                  id="toilet-longitude-error"
                  message={errors.longitude}
                />
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/60 px-3 py-2.5 text-[0.72rem] leading-relaxed text-muted">
                Tọa độ hợp lệ: vĩ độ −90…90, kinh độ −180…180. Có thể nhập tay
                hoặc chọn trực tiếp trên bản đồ.
              </div>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="page-kicker">Vận hành</p>
              <h2 className="panel-title mt-1">Giờ mở cửa & tiện ích</h2>
            </div>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <TriStateSelect
              id="toilet-is-open-24h"
              label="Mở 24/7"
              value={values.isOpen24h}
              onChange={(value) => updateField("isOpen24h", value)}
              disabled={pending}
              trueLabel="Mở 24/7"
              falseLabel="Có giờ mở cửa"
            />
            <TriStateSelect
              id="toilet-is-free"
              label="Chi phí"
              value={values.isFree}
              onChange={(value) => updateField("isFree", value)}
              disabled={pending}
              trueLabel="Miễn phí"
              falseLabel="Có thu phí"
            />
            <div>
              <label htmlFor="toilet-opening-hours" className="label">
                Giờ mở cửa (ghi chú)
              </label>
              <input
                id="toilet-opening-hours"
                type="text"
                className="input"
                placeholder="VD: 06:00 - 22:00 hằng ngày"
                value={values.openingHours}
                onChange={(event) =>
                  updateField("openingHours", event.target.value)
                }
                maxLength={100}
                aria-invalid={errors.openingHours ? true : undefined}
                aria-describedby={
                  errors.openingHours
                    ? "toilet-opening-hours-error"
                    : undefined
                }
                disabled={pending}
                autoComplete="off"
              />
              <FieldError
                id="toilet-opening-hours-error"
                message={errors.openingHours}
              />
              <p className="hint">
                Tối đa 100 ký tự; có thể dùng “24/7” hoặc “HH:MM-HH:MM”.
              </p>
            </div>

            <div>
              <label htmlFor="toilet-opening-time" className="label">
                Giờ mở cửa
              </label>
              <input
                id="toilet-opening-time"
                type="time"
                className="input"
                value={values.openingTime}
                onChange={(event) =>
                  updateField("openingTime", event.target.value)
                }
                aria-invalid={errors.openingTime ? true : undefined}
                aria-describedby={
                  errors.openingTime ? "toilet-opening-time-error" : undefined
                }
                disabled={pending}
              />
              <FieldError
                id="toilet-opening-time-error"
                message={errors.openingTime}
              />
            </div>
            <div>
              <label htmlFor="toilet-closing-time" className="label">
                Giờ đóng cửa
              </label>
              <input
                id="toilet-closing-time"
                type="time"
                className="input"
                value={values.closingTime}
                onChange={(event) =>
                  updateField("closingTime", event.target.value)
                }
                aria-invalid={errors.closingTime ? true : undefined}
                aria-describedby={
                  errors.closingTime
                    ? "toilet-closing-time-error"
                    : undefined
                }
                disabled={pending}
              />
              <FieldError
                id="toilet-closing-time-error"
                message={errors.closingTime}
              />
            </div>

            <div className="border-t border-line pt-4 sm:col-span-2 lg:col-span-3">
              <p className="label mb-3">Tiện ích</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {FACILITY_FIELDS.map((item) => (
                  <TriStateSelect
                    key={item.field}
                    id={`toilet-${item.field}`}
                    label={item.label}
                    value={values[item.field]}
                    onChange={(value) => updateField(item.field, value)}
                    disabled={pending}
                    hint={item.hint}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="page-kicker">Nguồn & thống kê</p>
              <h2 className="panel-title mt-1">
                Dữ liệu nguồn & tổng hợp
              </h2>
            </div>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div>
              <label htmlFor="toilet-source" className="label">
                Nguồn dữ liệu
              </label>
              <input
                id="toilet-source"
                type="text"
                className="input"
                placeholder="VD: COMMUNITY, OSM, FIELD_SURVEY"
                value={values.source}
                onChange={(event) => updateField("source", event.target.value)}
                maxLength={50}
                aria-invalid={errors.source ? true : undefined}
                aria-describedby={
                  errors.source ? "toilet-source-error" : undefined
                }
                disabled={pending}
                autoComplete="off"
              />
              <FieldError id="toilet-source-error" message={errors.source} />
            </div>
            <div>
              <label htmlFor="toilet-source-id" className="label">
                Mã nguồn
              </label>
              <input
                id="toilet-source-id"
                type="text"
                className="input"
                placeholder="ID đối chiếu từ hệ thống nguồn (nếu có)"
                value={values.sourceId}
                onChange={(event) =>
                  updateField("sourceId", event.target.value)
                }
                maxLength={255}
                aria-invalid={errors.sourceId ? true : undefined}
                aria-describedby={
                  errors.sourceId ? "toilet-source-id-error" : undefined
                }
                disabled={pending}
                autoComplete="off"
              />
              <FieldError
                id="toilet-source-id-error"
                message={errors.sourceId}
              />
            </div>

            {mode === "create" ? (
              <>
                <div>
                  <label htmlFor="toilet-status" className="label">
                    Trạng thái WC
                  </label>
                  <select
                    id="toilet-status"
                    className="select"
                    value={values.status}
                    onChange={(event) =>
                      updateField(
                        "status",
                        event.target.value as ToiletStatus,
                      )
                    }
                    aria-invalid={errors.status ? true : undefined}
                    aria-describedby={
                      errors.status ? "toilet-status-error" : undefined
                    }
                    disabled={pending}
                  >
                    {TOILET_STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {toiletStatusLabel(value)}
                      </option>
                    ))}
                  </select>
                  <FieldError
                    id="toilet-status-error"
                    message={errors.status}
                  />
                </div>
                <div>
                  <label
                    htmlFor="toilet-verification-status"
                    className="label"
                  >
                    Trạng thái kiểm duyệt
                  </label>
                  <select
                    id="toilet-verification-status"
                    className="select"
                    value={values.verificationStatus}
                    onChange={(event) =>
                      updateField(
                        "verificationStatus",
                        event.target.value as VerificationStatus,
                      )
                    }
                    aria-invalid={
                      errors.verificationStatus ? true : undefined
                    }
                    aria-describedby={
                      errors.verificationStatus
                        ? "toilet-verification-status-error"
                        : undefined
                    }
                    disabled={pending}
                  >
                    {VERIFICATION_STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {verificationStatusLabel(value)}
                      </option>
                    ))}
                  </select>
                  <FieldError
                    id="toilet-verification-status-error"
                    message={errors.verificationStatus}
                  />
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-3 sm:col-span-2">
                <span className="text-xs font-medium text-ink-soft">
                  Hiển thị & kiểm duyệt:
                </span>
                <ToiletStatusBadge status={values.status} />
                <VerificationStatusBadge status={values.verificationStatus} />
                <span className="text-xs text-muted">
                  Thay đổi tại bảng Kiểm duyệt.
                </span>
              </div>
            )}

            <div>
              <label htmlFor="toilet-rating" className="label">
                Điểm đánh giá
              </label>
              <input
                id="toilet-rating"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                className="input font-mono text-xs"
                placeholder="0 - 5"
                value={values.rating}
                onChange={(event) =>
                  updateField("rating", event.target.value.replace(",", "."))
                }
                aria-invalid={errors.rating ? true : undefined}
                aria-describedby={
                  errors.rating ? "toilet-rating-error" : undefined
                }
                disabled={pending}
              />
              <FieldError id="toilet-rating-error" message={errors.rating} />
            </div>
            <div>
              <label htmlFor="toilet-cleanliness" className="label">
                Điểm sạch sẽ
              </label>
              <input
                id="toilet-cleanliness"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                className="input font-mono text-xs"
                placeholder="0 - 5"
                value={values.cleanlinessScore}
                onChange={(event) =>
                  updateField(
                    "cleanlinessScore",
                    event.target.value.replace(",", "."),
                  )
                }
                aria-invalid={errors.cleanlinessScore ? true : undefined}
                aria-describedby={
                  errors.cleanlinessScore
                    ? "toilet-cleanliness-error"
                    : undefined
                }
                disabled={pending}
              />
              <FieldError
                id="toilet-cleanliness-error"
                message={errors.cleanlinessScore}
              />
            </div>
            <div>
              <label htmlFor="toilet-review-count" className="label">
                Số lượng đánh giá
              </label>
              <input
                id="toilet-review-count"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                className="input font-mono text-xs"
                placeholder="0"
                value={values.reviewCount}
                onChange={(event) =>
                  updateField("reviewCount", event.target.value)
                }
                aria-invalid={errors.reviewCount ? true : undefined}
                aria-describedby={
                  errors.reviewCount ? "toilet-review-count-error" : undefined
                }
                disabled={pending}
              />
              <FieldError
                id="toilet-review-count-error"
                message={errors.reviewCount}
              />
              <p className="hint">
                Số liệu tổng hợp; hệ thống sẽ tính lại khi xoá đánh giá.
              </p>
            </div>
          </div>
        </section>
      </fieldset>

      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-coral/25 bg-coral-soft/50 px-4 py-3 text-sm leading-relaxed text-[#8f3524]"
        >
          <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{formError}</span>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-3 rounded-2xl border border-line bg-surface/95 p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-muted">
          {mode === "edit" ? (
            isDirty ? (
              <>
                <span
                  className="inline-flex h-2 w-2 rounded-full bg-amber"
                  aria-hidden="true"
                />
                Có thay đổi chưa lưu
              </>
            ) : (
              <>
                <IconCheck className="h-4 w-4 text-moss" />
                Mọi thay đổi đã được lưu
              </>
            )
          ) : (
            <span>
              Tọa độ đánh dấu * là bắt buộc; các trường khác có thể bổ sung
              sau.
            </span>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {cancelHref ? (
            <Link
              href={cancelHref}
              className={`btn btn-secondary ${
                pending ? "pointer-events-none opacity-50" : ""
              }`}
              aria-disabled={pending || undefined}
              tabIndex={pending ? -1 : undefined}
            >
              {mode === "edit" ? "Quay lại" : "Huỷ"}
            </Link>
          ) : null}

          {mode === "edit" ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleReset}
                disabled={!isDirty || pending}
              >
                <IconRefresh />
                Hoàn tác
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!isDirty || pending}
              >
                {pending ? (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                    aria-hidden="true"
                  />
                ) : (
                  <IconCheck />
                )}
                {pending ? "Đang lưu…" : "Lưu thay đổi"}
              </button>
            </>
          ) : (
            <button
              type="submit"
              className="btn btn-primary"
              disabled={pending}
            >
              {pending ? (
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                  aria-hidden="true"
                />
              ) : (
                <IconCheck />
              )}
              {pending ? "Đang tạo…" : "Tạo WC"}
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
