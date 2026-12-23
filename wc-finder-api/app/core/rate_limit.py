import ipaddress

from slowapi import Limiter

from app.core.config import get_settings

_nets_cache: tuple[str, tuple] = ("", ())


def _trusted_networks() -> tuple:
    global _nets_cache
    raw = (get_settings().TRUSTED_PROXY_IPS or "").strip()
    # Opt-out tường minh ở production: không tin header proxy của ai.
    if raw.lower() == "none":
        return ()
    if _nets_cache[0] == raw:
        return _nets_cache[1]
    nets = []
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        try:
            nets.append(ipaddress.ip_network(part, strict=False))
        except ValueError:
            continue
    _nets_cache = (raw, tuple(nets))
    return _nets_cache[1]


def _valid_ip(value: str | None) -> str | None:
    if not value:
        return None
    value = value.strip()
    if len(value) > 45:
        return None
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        return None


def _peer_is_trusted_proxy(peer: str | None) -> bool:
    addr = _valid_ip(peer)
    if not addr:
        return False
    ip = ipaddress.ip_address(addr)
    return any(ip in net for net in _trusted_networks())


def _client_key(request):
    # Chỉ tin header proxy khi peer trực tiếp là proxy/tunnel nội bộ
    # (cloudflared/nginx/docker gateway). Client internet gửi trực tiếp
    # CF-Connecting-IP/X-Forwarded-For giả mạo sẽ bị bỏ qua.
    peer = request.client.host if request.client else None
    if not _peer_is_trusted_proxy(peer):
        return _valid_ip(peer) or peer or "unknown"
    # Đứng sau Cloudflare/tunnel: CF-Connecting-IP do edge ghi đè = IP thật.
    cf = _valid_ip(request.headers.get("cf-connecting-ip"))
    if cf:
        return cf
    # Sau proxy append X-Forwarded-For: phần tử cuối là IP proxy thấy; phần
    # đầu do client tự gửi nên có thể giả mạo để né rate limit.
    hops = [
        h.strip()
        for h in (request.headers.get("x-forwarded-for") or "").split(",")
        if h.strip()
    ]
    for hop in reversed(hops):
        ip = _valid_ip(hop)
        if ip:
            return ip
    return _valid_ip(peer) or peer or "unknown"


def user_or_ip_key(request):
    """Rate limit theo user id trong Bearer token (nếu hợp lệ), fallback IP."""
    auth = request.headers.get("authorization") or ""
    if auth.lower().startswith("bearer "):
        token = auth.split(" ", 1)[1].strip()
        if token:
            try:
                from app.core.security import decode_token

                return "u:" + decode_token(token, expect_typ="access")
            except Exception:
                pass
    return "ip:" + _client_key(request)


# Đếm quota trên Redis để nhiều worker/instance dùng chung; Redis chết thì
# swallow_errors + in_memory_fallback giữ nguyên giới hạn thay vì trả 500.
_redis_url = get_settings().REDIS_URL or ""
limiter = Limiter(
    key_func=_client_key,
    storage_uri=_redis_url or "memory://",
    swallow_errors=True,
    in_memory_fallback_enabled=True,
)
