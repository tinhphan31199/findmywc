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
        client().setex(key, ttl, json.dumps(value, default=str))
    except Exception:
        pass

def invalidate_nearby_cache() -> int:
    """Delete matching nearby:* keys best-effort, fail-open. Returns deleted count."""
    try:
        c = client()
        n = 0
        for key in c.scan_iter("nearby:*"):
            try:
                c.delete(key)
                n += 1
            except Exception:
                continue
        return n
    except Exception:
        return 0
