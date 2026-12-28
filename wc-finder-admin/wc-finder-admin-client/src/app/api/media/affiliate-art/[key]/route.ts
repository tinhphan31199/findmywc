import { NextResponse } from "next/server";
import { serverConfig } from "@/lib/server/config";
import { problemResponse } from "@/lib/server/upstream";

export const dynamic = "force-dynamic";

const ART_KEY_PATTERN =
  /^(AFFILIATE_HERO|AFFILIATE_COLLECTION_WC|AFFILIATE_COLLECTION_TRAVEL|AFFILIATE_COLLECTION_MOTO|AFFILIATE_EMPTY)\.webp$/;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  if (!ART_KEY_PATTERN.test(key)) {
    return problemResponse(
      400,
      "Đường dẫn ảnh không hợp lệ",
      "Mã ảnh minh hoạ phải là một trong 5 ảnh Góc tiện ích.",
    );
  }

  const objectKey = `affiliate/art/${key}`;
  const upstreamUrl = `${serverConfig.wcFinderApiUrl}/api/v1/photos/view?key=${encodeURIComponent(objectKey)}&size=full`;

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers: { accept: "image/*,*/*;q=0.8" },
      cache: "no-store",
    });
  } catch {
    return problemResponse(
      502,
      "Không thể tải ảnh",
      "Không thể kết nối máy chủ ảnh.",
    );
  }

  if (!upstream.ok) {
    const status =
      upstream.status === 404
        ? 404
        : upstream.status >= 400 && upstream.status <= 599
          ? upstream.status
          : 502;
    if (status === 404) {
      return problemResponse(
        404,
        "Không tìm thấy ảnh",
        "Ảnh minh hoạ chưa được đồng bộ lên S3.",
      );
    }
    return problemResponse(
      status,
      "Không thể tải ảnh",
      "Máy chủ ảnh không thể trả về ảnh này.",
    );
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
