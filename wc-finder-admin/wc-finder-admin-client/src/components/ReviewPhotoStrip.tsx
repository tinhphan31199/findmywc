"use client";

import { useState } from "react";
import { IconExternal } from "./icons";
import { resolvePhotoUrls } from "@/lib/photos";
import type { ToiletPhoto } from "@/lib/types";

function ReviewPhotoThumb({
  photo,
  index,
}: {
  photo: ToiletPhoto;
  index: number;
}) {
  const urls = resolvePhotoUrls(photo);
  const [failed, setFailed] = useState(false);

  if (!urls.thumb || failed) {
    return null;
  }

  return (
    <a
      href={urls.full ?? urls.thumb}
      target="_blank"
      rel="noreferrer"
      className="group relative block h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted"
      aria-label={`Mở ảnh đánh giá ${index + 1} trong thẻ mới`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={urls.thumb}
        alt={`Ảnh đánh giá ${index + 1}`}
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

export default function ReviewPhotoStrip({
  photos,
  className = "",
}: {
  photos: ToiletPhoto[];
  className?: string;
}) {
  if (photos.length === 0) {
    return null;
  }

  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {photos.map((photo, index) => (
        <ReviewPhotoThumb key={photo.id} photo={photo} index={index} />
      ))}
    </div>
  );
}
