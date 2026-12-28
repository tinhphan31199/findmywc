import logging
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.core.cache import (
    DIRECTIONS_CACHE_TTL,
    PARKING_CACHE_TTL,
    cache_get,
    cache_set,
    directions_cache_key,
    parking_nearby_key,
)
from app.core.config import get_settings
from app.core.rate_limit import limiter, user_or_ip_key
from app.core.security import get_current_user
from app.services import goong_service, osrm_service, overpass_service

router = APIRouter(prefix="/route", tags=["route"])

log = logging.getLogger(__name__)

# ETA ước tính theo Goong Distance Matrix; cache ngắn để hấp thụ request
# dồn dập lúc pan/zoom phía app.
ETA_CACHE_TTL = 45
MAX_DESTS = 12


def _goong_api_key() -> str:
    key = get_settings().GOONG_API_KEY
    if not key:
        raise HTTPException(503, "Chưa cấu hình GOONG_API_KEY trên server")
    return key


@router.get("/eta")
@limiter.limit("20/minute")
@limiter.limit("20/minute", key_func=user_or_ip_key)
def traffic_eta(
    request: Request,
    origin_lat: float = Query(ge=-90, le=90),
    origin_lng: float = Query(ge=-180, le=180),
    dests: str = Query(min_length=3, max_length=800),
    user_id: str = Depends(get_current_user),
):
    """ETA lái xe ước tính (Goong Distance Matrix v2).

    `dests` = "lat,lng;lat,lng;..." tối đa 12 điểm. Kết quả trả về cùng thứ
    tự; phần tử null khi Goong không có ETA cho điểm đó. Goong không có dữ
    liệu giao thông thời gian thực nên đây là thời gian lái xe ước tính theo
    điều kiện thường, không phải ETA realtime. Lỗi provider (key chưa bật
    API...) -> 502 để app coi như không có dữ liệu và giữ thứ tự theo khoảng
    cách.
    """
    points: list[tuple[float, float]] = []
    for chunk in dests.split(";"):
        chunk = chunk.strip()
        if not chunk:
            continue
        try:
            lat_s, lng_s = chunk.split(",")
            lat, lng = float(lat_s), float(lng_s)
        except ValueError:
            raise HTTPException(422, "dests không hợp lệ")
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise HTTPException(422, "dests ngoài phạm vi")
        points.append((lat, lng))
    if not points:
        raise HTTPException(422, "dests rỗng")
    if len(points) > MAX_DESTS:
        raise HTTPException(422, f"tối đa {MAX_DESTS} điểm đích")

    ck = "route:eta:" + ";".join(
        [f"{origin_lat:.4f},{origin_lng:.4f}"] + [f"{a:.4f},{b:.4f}" for a, b in points]
    )
    hit = cache_get(ck)
    if hit is not None:
        return hit

    try:
        data = goong_service.distance_matrix(
            f"{origin_lat},{origin_lng}",
            "|".join(f"{a},{b}" for a, b in points),
            _goong_api_key(),
        )
    except httpx.HTTPStatusError as e:
        log.warning("distance matrix Goong HTTP %s", e.response.status_code)
        raise HTTPException(502, "Không gọi được Goong Distance Matrix") from e
    except httpx.HTTPError as e:
        log.warning("distance matrix Goong lỗi: %s", type(e).__name__)
        raise HTTPException(502, "Không gọi được Goong Distance Matrix") from e
    if data.get("status") and data.get("status") != "OK":
        log.warning("distance matrix Goong status=%s", data.get("status"))
        raise HTTPException(502, f"Goong: {data.get('status')}")
    elements = (data.get("rows") or [{}])[0].get("elements") or []
    results = []
    for el in elements:
        if el.get("status") != "OK":
            results.append(None)
            continue
        duration = el.get("duration") or {}
        distance = el.get("distance") or {}
        results.append(
            {
                "eta_seconds": duration.get("value"),
                "distance_meters": distance.get("value"),
            }
        )
    out = {"results": results}
    cache_set(ck, out, ETA_CACHE_TTL)
    return out


@router.get("/directions")
@limiter.limit("60/minute")
@limiter.limit("60/minute", key_func=user_or_ip_key)
def directions(
    request: Request,
    origin_lat: float = Query(ge=-90, le=90),
    origin_lng: float = Query(ge=-180, le=180),
    dest_lat: float = Query(ge=-90, le=90),
    dest_lng: float = Query(ge=-180, le=180),
    mode: Literal["foot", "motorbike", "car"] = Query("foot"),
    user_id: str = Depends(get_current_user),
):
    """Lộ trình chi tiết qua OSRM, cache Redis theo cặp điểm + phương tiện."""
    o_lat = round(origin_lat, 4) + 0.0
    o_lng = round(origin_lng, 4) + 0.0
    d_lat = round(dest_lat, 4) + 0.0
    d_lng = round(dest_lng, 4) + 0.0
    ck = directions_cache_key(o_lat, o_lng, d_lat, d_lng, mode)
    hit = cache_get(ck)
    if hit is not None:
        return hit

    out = None
    try:
        out = osrm_service.directions(o_lat, o_lng, d_lat, d_lng, mode)
    except httpx.HTTPStatusError as e:
        log.warning("directions OSRM HTTP %s", e.response.status_code)
    except (httpx.HTTPError, ValueError) as e:
        log.warning("directions OSRM lỗi: %s", type(e).__name__)
    if not out:
        raise HTTPException(502, "Không tính được lộ trình, thử lại sau")
    cache_set(ck, out, DIRECTIONS_CACHE_TTL)
    return out


@router.get("/parking")
@limiter.limit("30/minute")
@limiter.limit("30/minute", key_func=user_or_ip_key)
def parking_nearby(
    request: Request,
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    mode: Literal["motorbike", "car"] = Query("motorbike"),
    radius_m: int = Query(500, ge=200, le=1500),
    user_id: str = Depends(get_current_user),
):
    """Gợi ý bãi đỗ xe máy/ô tô quanh WC từ OpenStreetMap (Overpass), cache Redis."""
    c_lat = round(lat, 4) + 0.0
    c_lng = round(lng, 4) + 0.0
    ck = parking_nearby_key(c_lat, c_lng, mode, radius_m)
    hit = cache_get(ck)
    if hit is not None:
        return hit

    try:
        items = overpass_service.nearby_parking(c_lat, c_lng, mode, radius_m=radius_m)
    except httpx.HTTPStatusError as e:
        log.warning("parking Overpass HTTP %s", e.response.status_code)
        raise HTTPException(502, "Chưa tải được gợi ý bãi đỗ, thử lại sau") from e
    except (httpx.HTTPError, ValueError) as e:
        log.warning("parking Overpass lỗi: %s", type(e).__name__)
        raise HTTPException(502, "Chưa tải được gợi ý bãi đỗ, thử lại sau") from e
    out = {
        "items": items,
        "mode": mode,
        "radiusMeters": radius_m,
        "source": "OpenStreetMap",
    }
    cache_set(ck, out, PARKING_CACHE_TTL)
    return out
