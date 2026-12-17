from slowapi import Limiter

from app.core.config import get_settings


def _client_key(request):
    # Đứng sau Cloudflare/tunnel: CF-Connecting-IP do edge ghi đè = IP thật.
    # Sau proxy append X-Forwarded-For: phần tử cuối là IP proxy thấy; phần
    # đầu do client tự gửi nên có thể giả mạo để né rate limit.
    cf = (request.headers.get("cf-connecting-ip") or "").strip()
    if cf:
        return cf
    hops = [p.strip() for p in (request.headers.get("x-forwarded-for") or "").split(",")
            if p.strip()]
    if hops:
        return hops[-1]
    return request.client.host if request.client else "unknown"


# Đếm quota trên Redis để nhiều worker/instance dùng chung; Redis chết thì
# swallow_errors + in_memory_fallback giữ nguyên giới hạn thay vì trả 500.
_redis_url = get_settings().REDIS_URL or ""
limiter = Limiter(
    key_func=_client_key,
    storage_uri=_redis_url or "memory://",
    swallow_errors=True,
    in_memory_fallback_enabled=True,
)
