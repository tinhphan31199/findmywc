import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.core.cache import cache_get, cache_set
from app.core.config import get_settings
from app.core.rate_limit import limiter, user_or_ip_key
from app.core.security import get_current_user
from app.services import goong_service

router = APIRouter(prefix="/route", tags=["route"])

log = logging.getLogger(__name__)

DISTANCE_MATRIX_URL = "https://maps.googleapis.com/maps/api/distancematrix/json"
DIRECTIONS_URL = "https://maps.googleapis.com/maps/api/directions/json"
# ETA giao thông đổi liên tục, nhưng pan/zoom phía app có thể bắn request
# dồn dập -> cache ngắn để hấp thụ, vẫn đủ tươi cho UI.
ETA_CACHE_TTL = 45
MAX_DESTS = 12


def _api_key() -> str:
    key = get_settings().GOOGLE_PLACES_API_KEY
    if not key:
        raise HTTPException(503, "Chưa cấu hình GOOGLE_PLACES_API_KEY trên server")
    return key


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
    """ETA lái xe theo giao thông hiện tại (Google Distance Matrix / Goong v2).

    `dests` = "lat,lng;lat,lng;..." tối đa 12 điểm. Kết quả trả về cùng thứ
    tự; phần tử null khi provider không có ETA cho điểm đó. Goong v2 chỉ trả
    duration tĩnh nên `traffic=false`. Lỗi provider (key chưa bật API...)
    -> 502 để app coi như không có dữ liệu và giữ thứ tự theo khoảng cách.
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

    if get_settings().MAP_PROVIDER == "goong":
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
                    "traffic": False,
                }
            )
        out = {"results": results}
        cache_set(ck, out, ETA_CACHE_TTL)
        return out

    try:
        resp = httpx.get(
            DISTANCE_MATRIX_URL,
            params={
                "origins": f"{origin_lat},{origin_lng}",
                "destinations": "|".join(f"{a},{b}" for a, b in points),
                "mode": "driving",
                # departure_time=now bật duration_in_traffic (ETA theo giao thông).
                "departure_time": "now",
                "language": "vi",
                "key": _api_key(),
            },
            timeout=8,
        )
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPError:
        raise HTTPException(502, "Không gọi được Google Distance Matrix")

    if data.get("status") != "OK":
        log.warning(
            "distance matrix status=%s msg=%s",
            data.get("status"),
            (data.get("error_message") or "")[:200],
        )
        raise HTTPException(502, f"Google: {data.get('status')}")

    elements = (data.get("rows") or [{}])[0].get("elements") or []
    results = []
    for el in elements:
        if el.get("status") != "OK":
            results.append(None)
            continue
        duration = el.get("duration_in_traffic") or el.get("duration") or {}
        distance = el.get("distance") or {}
        results.append(
            {
                "eta_seconds": duration.get("value"),
                "distance_meters": distance.get("value"),
                "traffic": "duration_in_traffic" in el,
            }
        )
    out = {"results": results}
    cache_set(ck, out, ETA_CACHE_TTL)
    return out


@router.get("/traffic")
@limiter.limit("20/minute")
@limiter.limit("20/minute", key_func=user_or_ip_key)
def route_traffic(
    request: Request,
    points: str = Query(min_length=3, max_length=800),
    user_id: str = Depends(get_current_user),
):
    """Màu giao thông từng khúc dọc tuyến đang vẽ (Google / Goong Directions v2).

    `points` = "lat,lng;..." 2-12 mốc chia khúc dọc tuyến. Với Google, mỗi
    leg giữa 2 mốc có duration (giờ chuẩn) + duration_in_traffic (giờ thực tế);
    tỷ lệ giữa chúng quyết định màu: <1.15 xanh (thoáng), <1.45 cam (đông),
    còn lại đỏ (ùn tắc). Goong v2 không có duration_in_traffic/waypoints nên
    trả tổng ETA/khoảng cách ở leg đầu, `level=null` để app vẽ 1 màu mặc định.
    Lỗi provider (key chưa bật Directions API...) -> 502.
    """
    pts: list[tuple[float, float]] = []
    for chunk in points.split(";"):
        chunk = chunk.strip()
        if not chunk:
            continue
        try:
            lat_s, lng_s = chunk.split(",")
            lat, lng = float(lat_s), float(lng_s)
        except ValueError:
            raise HTTPException(422, "points không hợp lệ")
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise HTTPException(422, "points ngoài phạm vi")
        pts.append((lat, lng))
    if len(pts) < 2:
        raise HTTPException(422, "cần ít nhất 2 mốc")
    if len(pts) > 12:
        raise HTTPException(422, "tối đa 12 mốc")

    ck = "route:traffic:" + ";".join(f"{a:.4f},{b:.4f}" for a, b in pts)
    hit = cache_get(ck)
    if hit is not None:
        return hit

    if get_settings().MAP_PROVIDER == "goong":
        # Goong Directions v2 không có dữ liệu giao thông realtime/waypoints:
        # gọi 1 lần origin -> mốc cuối, trả tổng ETA/khoảng cách ở leg đầu,
        # các khúc còn lại null để app giữ màu mặc định.
        try:
            data = goong_service.directions(
                f"{pts[0][0]},{pts[0][1]}",
                f"{pts[-1][0]},{pts[-1][1]}",
                _goong_api_key(),
            )
        except httpx.HTTPStatusError as e:
            log.warning("directions Goong HTTP %s", e.response.status_code)
            raise HTTPException(502, "Không gọi được Goong Directions") from e
        except httpx.HTTPError as e:
            log.warning("directions Goong lỗi: %s", type(e).__name__)
            raise HTTPException(502, "Không gọi được Goong Directions") from e
        status = data.get("status")
        if status and status != "OK":
            log.warning("directions Goong status=%s", status)
            raise HTTPException(502, f"Goong: {status}")
        routes = data.get("routes") or []
        if not routes:
            log.warning("directions Goong không có routes")
            raise HTTPException(502, "Goong: no routes")
        total_eta = None
        total_distance = None
        for leg in routes[0].get("legs") or []:
            dur = (leg.get("duration") or {}).get("value")
            dist = (leg.get("distance") or {}).get("value")
            if dur is not None:
                total_eta = (total_eta or 0) + dur
            if dist is not None:
                total_distance = (total_distance or 0) + dist
        legs = [
            {
                "ratio": None,
                "level": None,
                "eta_seconds": total_eta,
                "distance_meters": total_distance,
            }
        ] + [None] * (len(pts) - 2)
        out = {"legs": legs}
        cache_set(ck, out, ETA_CACHE_TTL)
        return out

    params = {
        "origin": f"{pts[0][0]},{pts[0][1]}",
        "destination": f"{pts[-1][0]},{pts[-1][1]}",
        "mode": "driving",
        "departure_time": "now",
        "traffic_model": "best_guess",
        "language": "vi",
        "key": _api_key(),
    }
    if len(pts) > 2:
        params["waypoints"] = "|".join(f"{a},{b}" for a, b in pts[1:-1])
    try:
        resp = httpx.get(DIRECTIONS_URL, params=params, timeout=8)
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPError:
        raise HTTPException(502, "Không gọi được Google Directions")

    if data.get("status") != "OK":
        log.warning(
            "directions status=%s msg=%s",
            data.get("status"),
            (data.get("error_message") or "")[:200],
        )
        raise HTTPException(502, f"Google: {data.get('status')}")

    legs = []
    for leg in (data.get("routes") or [{}])[0].get("legs") or []:
        dur = (leg.get("duration") or {}).get("value")
        dit = (leg.get("duration_in_traffic") or {}).get("value")
        ratio = None
        level = None
        if dur and dit is not None:
            ratio = dit / dur
            if ratio < 1.15:
                level = "smooth"
            elif ratio < 1.45:
                level = "slow"
            else:
                level = "jam"
        legs.append(
            {
                "ratio": ratio,
                "level": level,
                "eta_seconds": dit or dur,
                "distance_meters": (leg.get("distance") or {}).get("value"),
            }
        )
    out = {"legs": legs}
    cache_set(ck, out, ETA_CACHE_TTL)
    return out
