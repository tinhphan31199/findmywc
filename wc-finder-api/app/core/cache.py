import json, hashlib, redis
from app.core.config import get_settings

def client():
    return redis.from_url(get_settings().REDIS_URL, decode_responses=True)

def cache_key(lat: float, lng: float, filters: str) -> str:
    h = hashlib.md5(f"{round(lat,5)}:{round(lng,5)}:{filters}".encode()).hexdigest()[:8]
    return f"nearby:{h}:{filters}"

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
