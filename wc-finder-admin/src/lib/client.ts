import type { ApiProblem } from "./types";

export const UNAUTHORIZED_EVENT = "wc-admin-unauthorized";

export class ApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly detail?: string;
  readonly payload?: unknown;

  constructor(status: number, title: string, detail?: string, payload?: unknown) {
    super(detail ? `${title}: ${detail}` : title);
    this.name = "ApiError";
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.payload = payload;
  }
}

export function errorMessage(
  error: unknown,
  fallback = "Đã xảy ra lỗi. Vui lòng thử lại.",
): string {
  if (error instanceof ApiError) {
    const detail = error.detail?.trim();
    const title = error.title?.trim();
    if (detail) {
      return error.status === 0 && title ? `${title}. ${detail}` : detail;
    }
    if (title) {
      return title;
    }
    return fallback;
  }
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message) {
      return message;
    }
  }
  return fallback;
}

export interface AdminFetchOptions {
  method?: string;
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
}

function isPassthroughBody(value: unknown): value is BodyInit {
  return (
    typeof value === "string" ||
    (typeof FormData !== "undefined" && value instanceof FormData) ||
    (typeof Blob !== "undefined" && value instanceof Blob) ||
    (typeof URLSearchParams !== "undefined" && value instanceof URLSearchParams) ||
    value instanceof ArrayBuffer
  );
}

function fallbackTitle(status: number): string {
  if (status === 401) {
    return "Phiên đăng nhập đã hết hạn";
  }
  if (status === 403) {
    return "Không có quyền truy cập";
  }
  if (status === 404) {
    return "Không tìm thấy dữ liệu";
  }
  if (status === 429) {
    return "Thao tác quá nhanh";
  }
  return "Đã xảy ra lỗi";
}

async function readProblem(response: Response): Promise<ApiProblem> {
  const fallback = fallbackTitle(response.status);
  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.toLowerCase().includes("application/json")) {
      const data: unknown = await response.json();
      if (typeof data === "object" && data !== null && !Array.isArray(data)) {
        const record = data as Record<string, unknown>;
        const rawTitle = typeof record.title === "string" ? record.title.trim() : "";
        const rawDetail = typeof record.detail === "string" ? record.detail.trim() : "";
        const title = rawTitle || rawDetail || fallback;
        const detail = rawDetail && rawDetail !== title ? rawDetail : undefined;
        return { title, status: response.status, detail };
      }
    }
  } catch {
    return { title: fallback, status: response.status };
  }
  return { title: fallback, status: response.status };
}

function sanitizeDownloadFilename(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, "_")
    .replace(/[\\/]/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/[<>:"|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return cleaned || fallback;
}

export function filenameFromContentDisposition(
  header: string | null | undefined,
  fallback = "download",
): string {
  if (!header) {
    return fallback;
  }
  const extended = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i);
  if (extended?.[1]) {
    const raw = extended[1].trim().replace(/^"|"$/g, "");
    try {
      return sanitizeDownloadFilename(decodeURIComponent(raw), fallback);
    } catch {
      return sanitizeDownloadFilename(raw, fallback);
    }
  }
  const quoted = header.match(/filename\s*=\s*"([^"]*)"/i);
  if (quoted?.[1] !== undefined) {
    return sanitizeDownloadFilename(quoted[1], fallback);
  }
  const bare = header.match(/filename\s*=\s*([^;]+)/i);
  if (bare?.[1]) {
    return sanitizeDownloadFilename(
      bare[1].trim().replace(/^"|"$/g, ""),
      fallback,
    );
  }
  return fallback;
}

export async function adminDownload(
  path: string,
  fallbackFilename: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "GET",
      headers: {
        accept: "text/csv, application/json, */*",
      },
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "Không thể kết nối máy chủ",
      "Kiểm tra kết nối mạng và thử lại.",
    );
  }

  if (response.status === 401 && typeof window !== "undefined") {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  if (!response.ok) {
    const problem = await readProblem(response);
    throw new ApiError(response.status, problem.title, problem.detail, problem);
  }

  const blob = await response.blob();
  const filename = filenameFromContentDisposition(
    response.headers.get("content-disposition"),
    fallbackFilename,
  );
  if (typeof document !== "undefined") {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  return filename;
}

export async function adminFetch<T>(
  path: string,
  options: AdminFetchOptions = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  if (!headers.has("accept")) {
    headers.set("accept", "application/json");
  }

  let body: BodyInit | undefined;
  if (options.body !== undefined && options.body !== null) {
    if (isPassthroughBody(options.body)) {
      body = options.body;
    } else {
      if (!headers.has("content-type")) {
        headers.set("content-type", "application/json");
      }
      body = JSON.stringify(options.body);
    }
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : body,
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError(
      0,
      "Không thể kết nối máy chủ",
      "Kiểm tra kết nối mạng và thử lại.",
    );
  }

  if (response.status === 401 && typeof window !== "undefined") {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  if (!response.ok) {
    const problem = await readProblem(response);
    throw new ApiError(response.status, problem.title, problem.detail, problem);
  }
  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().includes("application/json")) {
    return (await response.json()) as T;
  }
  return (await response.text()) as unknown as T;
}
