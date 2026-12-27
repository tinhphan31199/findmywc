"use client";

import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  IconAlert,
  IconCamera,
  IconExternal,
  IconEye,
  IconEyeOff,
  IconTrash,
  IconUpload,
} from "./icons";
import { PhotoStatusBadge } from "./StatusBadge";
import { useToast } from "./ToastProvider";
import { adminFetch, errorMessage } from "@/lib/client";
import { formatDateTime, shortId } from "@/lib/format";
import { resolvePhotoUrls } from "@/lib/photos";
import type { PhotoStatus, ToiletPhoto } from "@/lib/types";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_EXTENSION = /\.(jpe?g|png|webp)$/i;
const INVALID_TYPE_MESSAGE = "Chỉ hỗ trợ ảnh JPEG, PNG hoặc WEBP.";

function validatePhotoFile(file: File): string | null {
  if (file.size === 0) {
    return "Tệp ảnh rỗng.";
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return "Ảnh tối đa 5MB.";
  }
  if (file.type) {
    if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
      return INVALID_TYPE_MESSAGE;
    }
  } else if (!ALLOWED_EXTENSION.test(file.name)) {
    return INVALID_TYPE_MESSAGE;
  }
  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function PhotoThumb({ photo }: { photo: ToiletPhoto }) {
  const urls = resolvePhotoUrls(photo);
  const [failed, setFailed] = useState(false);
  const hiddenOrDeleted = photo.status !== "ACTIVE";

  if (!urls.thumb || failed || hiddenOrDeleted) {
    return (
      <div className="flex h-20 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line bg-surface-muted px-2 text-center text-[0.62rem] leading-tight text-muted">
        <IconCamera className="h-4 w-4" />
        <span>
          {photo.status === "HIDDEN"
            ? "Ảnh đang ẩn"
            : photo.status === "DELETED"
              ? "Ảnh đã xoá"
              : "Không tải được ảnh"}
        </span>
      </div>
    );
  }

  return (
    <a
      href={urls.full ?? urls.thumb}
      target="_blank"
      rel="noreferrer"
      className="group relative block h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted"
      aria-label="Mở ảnh đầy đủ trong thẻ mới"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={urls.thumb}
        alt="Ảnh WC"
        loading="lazy"
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        onError={() => setFailed(true)}
      />
      <span
        className="absolute right-1 bottom-1 inline-flex h-5 w-5 items-center justify-center rounded-md bg-brand-950/75 text-white opacity-0 transition-opacity group-hover:opacity-100"
        aria-hidden="true"
      >
        <IconExternal className="h-3 w-3" />
      </span>
    </a>
  );
}

export interface PhotoManagerProps {
  toiletId: string;
  photos: ToiletPhoto[];
  canUpload: boolean;
  canModerate: boolean;
  onChanged: () => void | Promise<void>;
}

export default function PhotoManager({
  toiletId,
  photos,
  canUpload,
  canModerate,
  onChanged,
}: PhotoManagerProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const activeCount = photos.filter((photo) => photo.status === "ACTIVE").length;

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      setUploadError(null);
      return;
    }
    const validation = validatePhotoFile(file);
    if (validation) {
      setSelectedFile(null);
      setUploadError(validation);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }
    setSelectedFile(file);
    setUploadError(null);
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) {
      return;
    }
    if (!selectedFile) {
      setUploadError("Vui lòng chọn ảnh trước.");
      return;
    }
    const validation = validatePhotoFile(selectedFile);
    if (validation) {
      setUploadError(validation);
      return;
    }
    setUploading(true);
    setUploadError(null);
    let uploaded = false;
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      await adminFetch<ToiletPhoto>(
        `/api/admin/toilets/${toiletId}/photos`,
        { method: "POST", body: formData },
      );
      uploaded = true;
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      toast("Đã tải ảnh lên.", "success");
    } catch (cause) {
      setUploadError(errorMessage(cause, "Không thể tải ảnh lên."));
    } finally {
      setUploading(false);
    }
    if (uploaded) {
      try {
        await onChanged();
      } catch {
        // The upload succeeded; the page can still be refreshed manually.
      }
    }
  }

  async function updatePhotoStatus(photo: ToiletPhoto, nextStatus: PhotoStatus) {
    if (updatingId) {
      return;
    }
    setUpdatingId(photo.id);
    setActionError(null);
    let updated = false;
    try {
      await adminFetch<ToiletPhoto>(`/api/admin/photos/${photo.id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      updated = true;
      toast(
        nextStatus === "ACTIVE"
          ? "Đã hiển thị ảnh."
          : nextStatus === "HIDDEN"
            ? "Đã ẩn ảnh."
            : "Đã xoá ảnh.",
        "success",
      );
    } catch (cause) {
      setActionError(errorMessage(cause, "Không thể cập nhật trạng thái ảnh."));
    } finally {
      setUpdatingId(null);
    }
    if (updated) {
      try {
        await onChanged();
      } catch {
        // The state change succeeded; the page can still be refreshed manually.
      }
    }
  }

  const actionPending = updatingId !== null;

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="page-kicker">Hình ảnh</p>
          <h2 className="panel-title mt-1">Ảnh địa điểm</h2>
        </div>
        <span className="mono-code text-[0.68rem] text-muted">
          {activeCount}/{photos.length} hiển thị
        </span>
      </div>

      <div className="space-y-4 p-4">
        {photos.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-line bg-surface-muted/50 px-4 py-7 text-center">
            <span
              className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-muted"
              aria-hidden="true"
            >
              <IconCamera className="h-4 w-4" />
            </span>
            <p className="text-sm font-semibold text-ink">Chưa có ảnh nào</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {canUpload
                ? "Tải lên ảnh đầu tiên để người dùng thấy rõ địa điểm."
                : "WC này chưa có ảnh do cộng đồng hoặc quản trị viên tải lên."}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {photos.map((photo) => (
              <li
                key={`${photo.id}:${photo.status}`}
                className="rounded-xl border border-line bg-surface p-3"
              >
                <div className="flex gap-3">
                  <PhotoThumb photo={photo} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PhotoStatusBadge status={photo.status} />
                      <span className="mono-code text-[0.64rem] text-muted">
                        #{shortId(photo.id, 8)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[0.72rem] font-medium text-ink-soft">
                      {photo.reviewId
                        ? `Ảnh thảo luận #${shortId(photo.reviewId, 6)}`
                        : "Ảnh địa điểm"}
                    </p>
                    <p
                      className="mt-0.5 truncate text-[0.68rem] text-muted"
                      title={photo.userId}
                    >
                      Đăng bởi{" "}
                      {photo.userId.startsWith("admin:")
                        ? "quản trị viên"
                        : shortId(photo.userId, 12)}
                    </p>
                    <p className="mt-0.5 text-[0.68rem] text-muted">
                      {formatDateTime(photo.createdAt)}
                    </p>
                  </div>
                </div>

                {canModerate ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {photo.status === "ACTIVE" ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void updatePhotoStatus(photo, "HIDDEN")}
                          disabled={actionPending}
                        >
                          {updatingId === photo.id ? (
                            <span
                              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent"
                              aria-hidden="true"
                            />
                          ) : (
                            <IconEyeOff />
                          )}
                          Ẩn
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm text-coral hover:bg-coral-soft"
                          onClick={() => void updatePhotoStatus(photo, "DELETED")}
                          disabled={actionPending}
                        >
                          <IconTrash />
                          Xoá
                        </button>
                      </>
                    ) : null}
                    {photo.status === "HIDDEN" ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void updatePhotoStatus(photo, "ACTIVE")}
                          disabled={actionPending}
                        >
                          {updatingId === photo.id ? (
                            <span
                              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent"
                              aria-hidden="true"
                            />
                          ) : (
                            <IconEye />
                          )}
                          Hiển thị lại
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm text-coral hover:bg-coral-soft"
                          onClick={() => void updatePhotoStatus(photo, "DELETED")}
                          disabled={actionPending}
                        >
                          <IconTrash />
                          Xoá
                        </button>
                      </>
                    ) : null}
                    {photo.status === "DELETED" ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void updatePhotoStatus(photo, "ACTIVE")}
                        disabled={actionPending}
                      >
                        {updatingId === photo.id ? (
                          <span
                            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent"
                            aria-hidden="true"
                          />
                        ) : (
                          <IconEye />
                        )}
                        Khôi phục
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {actionError ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-coral/25 bg-coral-soft/50 px-3 py-2.5 text-xs leading-relaxed text-[#8f3524]"
          >
            <IconAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{actionError}</span>
          </p>
        ) : null}

        {canUpload ? (
          <form
            onSubmit={handleUpload}
            noValidate
            className="space-y-2.5 border-t border-line pt-4"
          >
            <div>
              <label htmlFor={`photo-upload-${toiletId}`} className="label">
                Tải ảnh mới lên
              </label>
              <input
                ref={fileInputRef}
                id={`photo-upload-${toiletId}`}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={handleFileChange}
                disabled={uploading}
                className="block w-full cursor-pointer rounded-xl border border-dashed border-line-strong bg-surface-muted/60 px-2.5 py-2 text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:border-brand-600"
              />
              <p className="hint">JPEG, PNG hoặc WEBP · tối đa 5MB.</p>
            </div>

            {selectedFile ? (
              <p className="truncate text-xs text-ink-soft">
                Đã chọn:{" "}
                <span className="font-semibold">{selectedFile.name}</span> (
                {formatFileSize(selectedFile.size)})
              </p>
            ) : null}

            {uploadError ? (
              <p
                role="alert"
                className="rounded-xl border border-coral/25 bg-coral-soft/50 px-3 py-2.5 text-xs leading-relaxed text-[#8f3524]"
              >
                {uploadError}
              </p>
            ) : null}

            <button
              type="submit"
              className="btn btn-secondary btn-block"
              disabled={!selectedFile || uploading}
            >
              {uploading ? (
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                  aria-hidden="true"
                />
              ) : (
                <IconUpload />
              )}
              {uploading ? "Đang tải ảnh…" : "Tải ảnh lên"}
            </button>
          </form>
        ) : null}
      </div>
    </section>
  );
}
