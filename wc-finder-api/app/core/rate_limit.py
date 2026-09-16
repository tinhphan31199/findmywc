from slowapi import Limiter


def _client_key(request):
    # Ưu tiên X-Forwarded-For khi chạy sau proxy/tunnel (cloudflare),
    # fallback về remote addr để không gom mọi client thành 1 key.
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    return request.client.host if request.client else "unknown"


limiter = Limiter(key_func=_client_key)
