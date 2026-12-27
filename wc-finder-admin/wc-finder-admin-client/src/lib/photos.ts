export type PhotoSize = "thumb" | "full";

function isDirectUrl(value: string): boolean {
  return (
    /^(https?:)?\/\//i.test(value) ||
    value.startsWith("/") ||
    /^(data|blob):/i.test(value)
  );
}

export function photoUrl(
  value: string | null | undefined,
  size: PhotoSize = "full",
): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (isDirectUrl(trimmed)) {
    return trimmed;
  }
  return `/api/media/photos?key=${encodeURIComponent(trimmed)}&size=${size}`;
}

export interface PhotoSourceInput {
  url: string | null | undefined;
  thumbnailUrl?: string | null;
}

export function resolvePhotoUrls(photo: PhotoSourceInput): {
  thumb: string | null;
  full: string | null;
} {
  const full = photoUrl(photo.url, "full");
  const thumb = photo.thumbnailUrl?.trim()
    ? photoUrl(photo.thumbnailUrl, "thumb")
    : photoUrl(photo.url, "thumb");
  return { thumb, full };
}
