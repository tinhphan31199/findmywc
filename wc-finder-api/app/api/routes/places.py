import logging
import re

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.core.cache import (
    PLACES_CACHE_TTL,
    cache_get,
    cache_set,
    places_autocomplete_key,
    places_detail_key,
)
from app.core.config import get_settings
from app.core.rate_limit import limiter, user_or_ip_key
from app.core.security import get_current_user
from app.services import goong_service

router = APIRouter(prefix="/places", tags=["places"])

log = logging.getLogger(__name__)

# Goong place_id có thể chứa '.' và padding '=' (vd: ...==.ZXhwYW5kMA==).
PLACE_ID_RE = re.compile(r"^[A-Za-z0-9._=-]{1,512}$")


def _goong_api_key() -> str:
    key = get_settings().GOONG_API_KEY
    if not key:
        raise HTTPException(503, "Chưa cấu hình GOONG_API_KEY trên server")
    return key


@router.get("/autocomplete")
@limiter.limit("30/minute")
@limiter.limit("30/minute", key_func=user_or_ip_key)
def autocomplete(
    request: Request,
    q: str = Query(min_length=2, max_length=200),
    lat: float | None = Query(None, ge=-90, le=90),
    lng: float | None = Query(None, ge=-180, le=180),
    user_id: str = Depends(get_current_user),
):
    ck = places_autocomplete_key(q, lat, lng)
    hit = cache_get(ck)
    if hit is not None:
        return hit
    try:
        data = goong_service.autocomplete(q, _goong_api_key(), lat=lat, lng=lng)
    except httpx.HTTPStatusError as e:
        log.warning("places autocomplete Goong HTTP %s", e.response.status_code)
        raise HTTPException(502, "Goong Places tạm lỗi, thử lại sau") from e
    except httpx.HTTPError as e:
        log.warning("places autocomplete Goong lỗi: %s", type(e).__name__)
        raise HTTPException(502, "Goong Places tạm lỗi, thử lại sau") from e
    status = data.get("status")
    if status and status != "OK":
        log.warning("places autocomplete Goong status=%s", status)
        raise HTTPException(502, f"Goong: {status}")
    items = []
    for p in data.get("predictions") or []:
        pid = p.get("place_id")
        if not pid:
            continue
        structured = p.get("structured_formatting") or {}
        items.append(
            {
                "placeId": pid,
                "primary": structured.get("main_text") or p.get("description") or "",
                "secondary": structured.get("secondary_text") or "",
                "description": p.get("description") or "",
            }
        )
    out = {"items": items, "total": len(items)}
    cache_set(ck, out, ttl=PLACES_CACHE_TTL)
    return out


@router.get("/{place_id}")
@limiter.limit("60/minute")
@limiter.limit("60/minute", key_func=user_or_ip_key)
def details(request: Request, place_id: str,
            user_id: str = Depends(get_current_user)):
    if not PLACE_ID_RE.match(place_id):
        raise HTTPException(422, "place_id không hợp lệ")
    ck = places_detail_key(place_id)
    hit = cache_get(ck)
    if hit is not None:
        return hit
    try:
        data = goong_service.place_detail(place_id, _goong_api_key())
    except httpx.HTTPStatusError as e:
        if e.response.status_code == 404:
            raise HTTPException(404, "place not found") from e
        log.warning("places details Goong HTTP %s", e.response.status_code)
        raise HTTPException(502, "Goong Places tạm lỗi, thử lại sau") from e
    except httpx.HTTPError as e:
        log.warning("places details Goong lỗi: %s", type(e).__name__)
        raise HTTPException(502, "Goong Places tạm lỗi, thử lại sau") from e
    status = data.get("status")
    if status and status != "OK":
        if status in ("ZERO_RESULTS", "NOT_FOUND"):
            raise HTTPException(404, "place not found")
        log.warning("places details Goong status=%s", status)
        raise HTTPException(502, f"Goong: {status}")
    result = data.get("result") or {}
    loc = (result.get("geometry") or {}).get("location") or {}
    out = {
        "placeId": result.get("place_id") or place_id,
        "name": result.get("name"),
        "address": result.get("formatted_address"),
        "latitude": loc.get("lat"),
        "longitude": loc.get("lng"),
    }
    cache_set(ck, out, ttl=PLACES_CACHE_TTL)
    return out
