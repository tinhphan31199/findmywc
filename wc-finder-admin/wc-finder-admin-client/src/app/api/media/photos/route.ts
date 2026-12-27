import { NextResponse } from "next/server";
import { serverConfig } from "@/lib/server/config";
import { problemResponse } from "@/lib/server/upstream";

export const dynamic = "force-dynamic";

const PHOTO_KEY_PATTERN =
  /^toilets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key")?.trim() ?? "";
  const size = url.searchParams.get("size")?.trim() || "full";

  if (!PHOTO_KEY_PATTERN.test(key)) {
    return problemResponse(
      400,
      "Đường dẫn ảnh không hợp lệ",
      "Mã ảnh phải có dạng toilets/<uuid>.(jpg|jpeg|png|webp).",
    );
  }
  if (size !== "full" && size !== "thumb") {
    return problemResponse(
      400,
      "Kích thước ảnh không hợp lệ",
      "Kích thước ảnh phải là full hoặc thumb.",
    );
  }

  const upstreamUrl = `${serverConfig.wcFinderApiUrl}/api/v1/photos/view?key=${encodeURIComponent(key)}&size=${encodeURIComponent(size)}`;

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers: { accept: "image/*,*/*;q=0.8" },
      cache: "no-store",
    });
  } catch {
    return problemResponse(502, "Không thể tải ảnh", "Không thể kết nối máy chủ ảnh.");
  }

  if (!upstream.ok) {
    const status =
      upstream.status === 404
        ? 404
        : upstream.status >= 400 && upstream.status <= 599
          ? upstream.status
          : 502;
    if (status === 404) {
      return problemResponse(404, "Không tìm thấy ảnh", "Ảnh không tồn tại hoặc đã bị ẩn.");
    }
    return problemResponse(status, "Không thể tải ảnh", "Máy chủ ảnh không thể trả về ảnh này.");
  }

  const contentType = upstream.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("image/")) {
    return problemResponse(
      502,
      "Phản hồi ảnh không hợp lệ",
      "Máy chủ ảnh trả về dữ liệu không phải ảnh.",
    );
  }

  const headers = new Headers();
  headers.set("content-type", contentType);
  const cacheControl = upstream.headers.get("cache-control");
  if (cacheControl) {
    headers.set("cache-control", cacheControl);
  }
  headers.set("x-content-type-options", "nosniff");

  return new NextResponse(upstream.body, { status: 200, headers });
}
