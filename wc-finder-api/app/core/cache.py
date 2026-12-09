import json, hashlib, redis
from app.core.config import get_settings

def client():
    return redis.from_url(get_settings().REDIS_URL, decode_responses=True)

def cache_key(lat: float, lng: float, filters: str) -> str:
    # P2: key ngắn cố định, không lộ raw filters, sha256 16 ký tự
    # (md5 8 ký tự trước đây dễ collision khi nhiều filter).
    h = hashlib.sha256(f"{round(lat,5)}:{round(lng,5)}:{filters}".encode()).hexdigest()[:16]
    return f"nearby:{h}"

def cache_get(key: str):
    try:
        v = client().get(key)
        return json.loads(v) if v else None
    except Exception:
        return None

def cache_set(key: str, value: dict, ttl: int = 60):
    try:
        client().set(key, json.dumps(value, default=str), ex=ttl)
    except Exception:
        pass

def invalidate_nearby_cache() -> int:
    """Delete matching nearby:* keys best-effort, fail-open. Returns deleted count."""
    return invalidate_pattern("nearby:*")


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


# Cache gợi ý địa chỉ (Places Autocomplete) — TTL ngắn để giảm quota
# khi người dùng xoá rồi gõ lại cùng từ khoá.
PLACES_CACHE_TTL = 600


def places_autocomplete_key(q: str, lat: float | None, lng: float | None) -> str:
    coords = f"{round(lat, 3)}:{round(lng, 3)}" if lat is not None and lng is not None else "-"
    h = hashlib.sha256(f"{q.strip().lower()}:{coords}".encode()).hexdigest()[:16]
    return f"places:ac:{h}"


def invalidate_pattern(pattern: str) -> int:
    """Xóa keys theo pattern, best-effort fail-open. Trả về số key đã xóa."""
    try:
        c = client()
        n = 0
        for key in c.scan_iter(pattern):
            try:
                c.delete(key)
                n += 1
            except Exception:
                continue
        return n
    except Exception:
        return 0


def invalidate_province_cache() -> int:
    """Xóa cache provinces/wards sau khi sync danh mục. Fail-open."""
    n = invalidate_pattern("provinces:*")
    return n + invalidate_pattern("wards:*")
