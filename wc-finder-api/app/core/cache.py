import hashlib
import json
import time

import redis

from app.core.config import get_settings

# Một client dùng chung cho cả process (tái sử dụng connection pool).
# Timeout ngắn để cache fail-open thật sự khi Redis chết thay vì treo request.
_client = None
# Redis vừa lỗi/timeout: bỏ qua cache trong vài giây để các request kế tiếp
# không phải chờ connect/socket timeout lặp lại trước khi fail-open.
_DOWN_COOLDOWN_S = 15.0
_down_until = 0.0


def _mark_down() -> None:
    global _down_until
    _down_until = time.monotonic() + _DOWN_COOLDOWN_S


def _available() -> bool:
    return time.monotonic() >= _down_until


def client():
    global _client
    if _client is None:
        _client = redis.from_url(
            get_settings().REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=0.3,
            socket_timeout=0.3,
        )
    return _client


def _nearby_version() -> str:
    if not _available():
        return "0"
    try:
        return client().get("nearby:ver") or "0"
    except Exception:
        _mark_down()
        return "0"


def cache_key(lat: float, lng: float, filters: str) -> str:
    # P2: key ngắn cố định, không lộ raw filters, sha256 16 ký tự
    # (md5 8 ký tự trước đây dễ collision khi nhiều filter).
    # Version trong key: invalidate_nearby_cache chỉ cần INCR thay vì SCAN.
    h = hashlib.sha256(f"{round(lat,5)}:{round(lng,5)}:{filters}".encode()).hexdigest()[:16]
    return f"nearby:{_nearby_version()}:{h}"


def cache_get(key: str):
    if not _available():
        return None
    try:
        v = client().get(key)
        return json.loads(v) if v else None
    except Exception:
        _mark_down()
        return None


def cache_set(key: str, value: dict, ttl: int = 60):
    if not _available():
        return
    try:
        client().set(key, json.dumps(value, default=str), ex=ttl)
    except Exception:
        _mark_down()


def invalidate_nearby_cache() -> int:
    """Bump version cache nearby (O(1), fail-open). Trả về version mới, 0 nếu lỗi."""
    if not _available():
        return 0
    try:
        return int(client().incr("nearby:ver"))
    except Exception:
        _mark_down()
        return 0


# Cache danh mục hành chính: ít thay đổi -> TTL 1 ngày.
PROVINCE_CACHE_TTL = 24 * 3600


def province_list_key(search: str | None) -> str:
    q = (search or "").strip().lower() or "all"
    h = hashlib.sha256(q.encode()).hexdigest()[:16]
    return f"provinces:list:{h}"


def wards_list_key(code: int, search: str | None, limit: int) -> str:
    q = (search or "").strip().lower() or "all"
    h = hashlib.sha256(f"{code}:{q}:{limit}".encode()).hexdigest()[:16]
    return f"provinces:{code}:wards:{h}"


def ward_detail_key(code: int) -> str:
    return f"wards:{code}"


# Cache lộ trình OSRM: tọa độ làm tròn 4 chữ số (~11 m) để lần mở lại gần đúng
# vị trí GPS vẫn trúng cache; OSRM không có giao thông thời gian thực nên giữ lâu.
DIRECTIONS_CACHE_TTL = 24 * 3600


def directions_cache_key(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    mode: str,
) -> str:
    coords = f"{origin_lat:.4f},{origin_lng:.4f};{dest_lat:.4f},{dest_lng:.4f}"
    digest = hashlib.sha256(f"{mode}:{coords}".encode()).hexdigest()[:16]
    return f"route:directions:{mode}:{digest}"

# Gợi ý địa chỉ (Places Autocomplete) — TTL ngắn để giảm quota
# khi người dùng xoá rồi gõ lại cùng từ khoá.
PLACES_CACHE_TTL = 600


def places_autocomplete_key(q: str, lat: float | None, lng: float | None) -> str:
    coords = f"{round(lat, 3)}:{round(lng, 3)}" if lat is not None and lng is not None else "-"
    h = hashlib.sha256(f"{q.strip().lower()}:{coords}".encode()).hexdigest()[:16]
    return f"places:ac:{h}"


def places_detail_key(place_id: str) -> str:
    h = hashlib.sha256(place_id.encode()).hexdigest()[:16]
    return f"places:detail:{h}"


def places_reverse_key(lat: float, lng: float) -> str:
    # Bo tròn 4 chữ số (~11m): GPS dao động vài mét vẫn trúng cache mà địa chỉ
    # trả về không đổi.
    h = hashlib.sha256(f"{round(lat, 4)}:{round(lng, 4)}".encode()).hexdigest()[:16]
    return f"places:rev:{h}"


def places_resolve_key(q: str, lat: float | None, lng: float | None) -> str:
    coords = f"{round(lat, 2)}:{round(lng, 2)}" if lat is not None and lng is not None else "-"
    folded = " ".join((q or "").strip().lower().split())
    h = hashlib.sha256(f"{folded}:{coords}".encode()).hexdigest()[:16]
    return f"places:resolve:{h}"


def places_resolve_many_key(q: str, lat: float | None, lng: float | None) -> str:
    # Danh sách ứng viên cùng tên: key riêng để cache cũ (1 dict) không đè.
    return places_resolve_key(q, lat, lng) + ":multi"


# Cache claims Google tokeninfo theo hash id_token (không lưu token gốc).
GOOGLE_TOKEN_CACHE_TTL = 300


def google_token_cache_key(id_token: str) -> str:
    h = hashlib.sha256(id_token.encode()).hexdigest()[:32]
    return f"google:token:{h}"


def invalidate_pattern(pattern: str) -> int:
    """Xóa keys theo pattern, best-effort fail-open. Trả về số key đã xóa."""
    if not _available():
        return 0
    try:
        c = client()
        keys = list(c.scan_iter(pattern, count=500))
        n = 0
        # Xoá theo lô thay vì từng lệnh DELETE một.
        for i in range(0, len(keys), 500):
            batch = keys[i:i + 500]
            try:
                c.delete(*batch)
                n += len(batch)
            except Exception:
                continue
        return n
    except Exception:
        _mark_down()
        return 0


def invalidate_province_cache() -> int:
    """Xóa cache provinces/wards sau khi sync danh mục. Fail-open."""
    n = invalidate_pattern("provinces:*")
    return n + invalidate_pattern("wards:*")


# --- Raw helpers cho auth hardening (fail-open y như cache) ---

def raw_get(key: str) -> str | None:
    if not _available():
        return None
    try:
        return client().get(key)
    except Exception:
        _mark_down()
        return None


def raw_set(key: str, value: str, ttl: int) -> None:
    if not _available():
        return
    try:
        client().set(key, value, ex=ttl)
    except Exception:
        _mark_down()


def raw_incr(key: str, ttl: int) -> int | None:
    if not _available():
        return None
    try:
        c = client()
        n = int(c.incr(key))
        if n == 1:
            c.expire(key, ttl)
        return n
    except Exception:
        _mark_down()
        return None


def raw_delete(key: str) -> None:
    if not _available():
        return
    try:
        client().delete(key)
    except Exception:
        _mark_down()


def _revoked_key(user_id: str) -> str:
    return f"auth:revoked:{user_id}"


def revoke_user_tokens(user_id: str) -> None:
    """Thu hồi mọi access/refresh token cấp trước thời điểm hiện tại."""
    ttl = (max(1, get_settings().REFRESH_TOKEN_EXPIRE_DAYS) + 1) * 86400
    raw_set(_revoked_key(user_id), str(time.time()), ttl)


def token_revoked_at(user_id: str) -> float | None:
    v = raw_get(_revoked_key(user_id))
    if not v:
        return None
    try:
        return float(v)
    except ValueError:
        return None
