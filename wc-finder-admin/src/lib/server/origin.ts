const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface OriginCheckRequest {
  method: string;
  url: string;
  headers: Headers;
}

export function isMutatingMethod(method: string): boolean {
  return MUTATING_METHODS.has(method.toUpperCase());
}

function firstHeaderValue(headers: Headers, name: string): string | null {
  const value = headers.get(name);
  if (!value) {
    return null;
  }
  const first = value.split(",")[0]?.trim();
  return first ? first : null;
}

export function expectedOrigin(headers: Headers, requestUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  const protocol = firstHeaderValue(headers, "x-forwarded-proto") ?? url.protocol.replace(/:$/, "");
  const host =
    firstHeaderValue(headers, "x-forwarded-host") ?? firstHeaderValue(headers, "host") ?? url.host;
  if (!host) {
    return null;
  }
  return `${protocol}://${host}`;
}

export function isAllowedOrigin(request: OriginCheckRequest): boolean {
  if (!isMutatingMethod(request.method)) {
    return true;
  }
  const origin = request.headers.get("origin");
  if (!origin) {
    return false;
  }
  const expected = expectedOrigin(request.headers, request.url);
  return expected !== null && origin === expected;
}
