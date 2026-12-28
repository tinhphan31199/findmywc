"""Resolve a place/landmark query to coordinates for nearby WC search.

Goong is used when configured, with OpenStreetMap Nominatim as fallback.
Every external failure is fail-soft: returning None lets the normal keyword
search continue.
"""
import logging
import math
import re
import unicodedata

import httpx

from app.core.cache import PLACES_CACHE_TTL, cache_get, cache_set, places_resolve_key
from app.core.config import get_settings
from app.services import goong_service

log = logging.getLogger("wc-finder.places")

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "Flushy-wc-finder/1.0 (Android app)"
TIMEOUT_SECONDS = 6.0

# Filter/category words that describe a kind of WC or place, not a proper
# landmark name ("Công viên", "WC sạch", "Trạm xăng"...).
GENERIC_TOKENS = {
    "wc", "nha", "ve", "sinh", "toilet", "restroom", "bathroom", "sach",
    "gan", "day", "quanh", "toi", "ban", "cua", "o", "tai", "va", "cac",
    "nhung", "mot", "cho", "voi", "khu", "vuc", "dia", "diem", "cong",
    "vien", "trung", "tam", "thuong", "mai", "tram", "xang", "sieu", "thi",
    "quan", "ca", "phe", "cafe", "coffee", "phuong", "xa", "huyen", "tinh",
    "duong", "hem", "ngo", "pho",
}

GENERIC_PHRASES = {
    "wc", "wc sach", "nha ve sinh", "nha ve sinh sach",
    "nha ve sinh cong cong", "cong vien", "trung tam thuong mai",
    "tram xang", "cay xang", "sieu thi", "ben xe", "nha ga",
    "quan ca phe", "ca phe", "cafe", "coffee", "quan an",
    "phuong xa", "dia diem", "dia diem noi tieng",
}


def fold_text(value: str | None) -> str:
    s = (value or "").strip().lower().replace("đ", "d")
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", s).strip()


def _tokens(value: str | None) -> list[str]:
    return re.findall(r"[a-z0-9]+", fold_text(value))


def _meaningful_tokens(query: str) -> list[str]:
    seen = set()
    out = []
    for tok in _tokens(query):
        if tok in GENERIC_TOKENS or tok in seen:
            continue
        seen.add(tok)
        out.append(tok)
    return out


def is_generic_query(query: str) -> bool:
    folded = fold_text(query)
    if not folded:
        return True
    if folded in GENERIC_PHRASES:
        return True
    compact = " ".join(_tokens(query))
    if compact in GENERIC_PHRASES:
        return True
    return not _meaningful_tokens(query)


def _candidate_matches(query: str, meaningful: list[str], name: str,
                       address: str) -> bool:
    if not meaningful:
        return False
    combined = f"{name} {address}"
    combined_folded = fold_text(combined)
    compact_query = " ".join(_tokens(query))
    if compact_query and compact_query in " ".join(_tokens(combined)):
        return True
    candidate_tokens = set(_tokens(combined))
    overlap = sum(1 for tok in meaningful if tok in candidate_tokens)
    required = max(1, math.ceil(len(meaningful) * 0.5))
    return overlap >= required


def _num(value):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(v) or not (-180 <= v <= 180):
        return None
    return v


def _coords(lat, lng):
    la, lo = _num(lat), _num(lng)
    if la is None or lo is None or not (-90 <= la <= 90):
        return None, None
    return la, lo


def _result(name, address, lat, lng, source):
    la, lo = _coords(lat, lng)
    if la is None or lo is None:
        return None
    clean_name = (name or "").strip()[:255] or (address or "").strip()[:255]
    if not clean_name:
        return None
    clean_address = (address or "").strip()[:2000] or None
    return {
        "name": clean_name,
        "address": clean_address,
        "latitude": la,
        "longitude": lo,
        "source": source,
    }


def _from_goong(query: str, meaningful: list[str], lat, lng) -> dict | None:
    s = get_settings()
    api_key = (s.GOONG_API_KEY or "").strip()
    if not api_key:
        return None
    try:
        data = goong_service.autocomplete(
            query, api_key, lat=lat, lng=lng, timeout=TIMEOUT_SECONDS)
    except Exception as exc:
        log.info("goong autocomplete failed (fallback): %s", type(exc).__name__)
        return None
    predictions = data.get("predictions") if isinstance(data, dict) else None
    if not isinstance(predictions, list):
        return None
    for pred in predictions[:5]:
        if not isinstance(pred, dict):
            continue
        place_id = pred.get("place_id")
        if not place_id:
            continue
        try:
            detail = goong_service.place_detail(
                place_id, api_key, timeout=TIMEOUT_SECONDS)
        except Exception as exc:
            log.info("goong detail failed (fallback): %s", type(exc).__name__)
            continue
        result = detail.get("result") if isinstance(detail, dict) else None
        if not isinstance(result, dict):
            continue
        geometry = result.get("geometry") or {}
        loc = geometry.get("location") if isinstance(geometry, dict) else None
        if not isinstance(loc, dict):
            continue
        structured = pred.get("structured_formatting") or {}
        name = result.get("name") or (
            structured.get("main_text") if isinstance(structured, dict) else None
        ) or pred.get("description") or result.get("formatted_address")
        address = (
            result.get("formatted_address")
            or result.get("address")
            or (pred.get("description") if pred.get("description") != name else None)
        )
        if not _candidate_matches(query, meaningful, name or "", address or ""):
            continue
        out = _result(name, address, loc.get("lat"), loc.get("lng"), "GOONG")
        if out:
            return out
    return None


def _from_nominatim(query: str, meaningful: list[str], lat, lng) -> dict | None:
    params = {
        "q": query,
        "format": "jsonv2",
        "limit": 5,
        "accept-language": "vi",
        "countrycodes": "vn",
    }
    la, lo = _num(lat), _num(lng)
    if la is not None and lo is not None and -90 <= la <= 90:
        params["viewbox"] = f"{lo - 0.35:.4f},{la + 0.35:.4f},{lo + 0.35:.4f},{la - 0.35:.4f}"
    try:
        resp = httpx.get(
            NOMINATIM_URL,
            params=params,
            headers={"User-Agent": USER_AGENT},
            timeout=TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
        data = resp.json()
    except Exception as exc:
        log.info("nominatim resolve failed (fail-soft): %s", type(exc).__name__)
        return None
    if not isinstance(data, list):
        return None
    for item in data[:5]:
        if not isinstance(item, dict):
            continue
        display = item.get("display_name") or ""
        name = item.get("name") or (display.split(",")[0] if display else "")
        if not _candidate_matches(query, meaningful, name or "", display):
            continue
        out = _result(name, display, item.get("lat"), item.get("lon"), "NOMINATIM")
        if out:
            return out
    return None


def resolve_place(query: str, lat: float | None = None,
                  lng: float | None = None) -> dict | None:
    """Return {name, address, latitude, longitude, source} or None."""
    q = (query or "").strip()
    if not q or len(q) > 100 or is_generic_query(q):
        return None
    meaningful = _meaningful_tokens(q)
    key = places_resolve_key(q, lat, lng)
    cached = cache_get(key)
    if isinstance(cached, dict) and _coords(cached.get("latitude"), cached.get("longitude"))[0] is not None:
        return cached
    found = _from_goong(q, meaningful, lat, lng)
    if found is None:
        found = _from_nominatim(q, meaningful, lat, lng)
    if found is not None:
        cache_set(key, found, ttl=PLACES_CACHE_TTL)
    return found
