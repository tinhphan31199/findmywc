import logging
import math
import re
import time

import httpx

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
# Cùng danh sách mirror với app/workers/osm_import.py: overpass-api.de có thể
# từ chối kết nối hoặc quá tải; lz4/z cùng cluster nhưng queue khác,
# private.coffee là mirror cộng đồng cuối.
OVERPASS_MIRRORS = [
    OVERPASS_URL,
    "https://lz4.overpass-api.de/api/interpreter",
    "https://z.overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
# Giới hạn tổng thời gian dưới timeout 8s phía app mobile để vẫn nhận được
# kết quả sau khi thử mirror thay vì bị client cắt kết nối.
OVERPASS_TIMEOUT_SECONDS = 4.0
OVERPASS_TOTAL_TIMEOUT_SECONDS = 6.5
OVERPASS_QUERY_TIMEOUT_SECONDS = 4

log = logging.getLogger(__name__)

_RESTRICTED_ACCESS = {"no", "private", "employees", "residents", "customers", "permit"}
_COVERED_PARKING = {"underground", "multi-storey", "roof", "building", "garage_boxes"}
_UNCOVERED_PARKING = {"surface", "street_side", "lane", "layby"}
_POSITIVE_INT_RE = re.compile(r"^\s*(\d{1,6})\s*$")


def _tag(tags: dict, key: str) -> str:
    value = tags.get(key)
    return value.strip().lower() if isinstance(value, str) else ""


def _parse_bool(tags: dict, key: str) -> bool | None:
    raw = _tag(tags, key)
    if raw in {"yes", "true", "1"}:
        return True
    if raw in {"no", "false", "0"}:
        return False
    return None


def _parse_capacity(tags: dict, mode: str) -> int | None:
    keys = (
        ("capacity:motorcycles", "capacity:motorcycle", "capacity")
        if mode == "motorbike"
        else ("capacity:cars", "capacity:car", "capacity")
    )
    for key in keys:
        raw = tags.get(key)
        if isinstance(raw, int) and not isinstance(raw, bool):
            return raw if 0 < raw <= 100_000 else None
        if isinstance(raw, str):
            match = _POSITIVE_INT_RE.match(raw)
            if match:
                value = int(match.group(1))
                if 0 < value <= 100_000:
                    return value
    return None


def _address(tags: dict) -> str | None:
    street = tags.get("addr:street") if isinstance(tags.get("addr:street"), str) else ""
    number = (
        tags.get("addr:housenumber") if isinstance(tags.get("addr:housenumber"), str) else ""
    )
    road = " ".join(part.strip() for part in (number, street) if part.strip())
    parts = [
        road,
        tags.get("addr:ward") if isinstance(tags.get("addr:ward"), str) else "",
        tags.get("addr:district") if isinstance(tags.get("addr:district"), str) else "",
    ]
    cleaned = [part.strip() for part in parts if part.strip()]
    return ", ".join(cleaned) or None


def _is_eligible(tags: dict, mode: str) -> bool:
    if _tag(tags, "access") in _RESTRICTED_ACCESS:
        return False
    amenity = _tag(tags, "amenity")
    if mode == "car":
        if amenity != "parking":
            return False
        if _tag(tags, "parking") == "motorcycle":
            return False
        if _tag(tags, "motor_vehicle") == "no" or _tag(tags, "motorcar") == "no":
            return False
        if _tag(tags, "motorcycle") in {"only", "designated"} and _tag(tags, "motorcar") != "yes":
            return False
        return True
    if amenity not in {"parking", "motorcycle_parking"}:
        return False
    if amenity == "parking" and (
        _tag(tags, "motorcycle") == "no"
        or _tag(tags, "moped") == "no"
        or _tag(tags, "motor_vehicle") == "no"
    ):
        return False
    return True


def _kind(tags: dict, mode: str) -> str:
    if (
        _tag(tags, "amenity") == "motorcycle_parking"
        or _tag(tags, "parking") == "motorcycle"
        or _tag(tags, "motorcycle") in {"yes", "designated", "only"}
        or _tag(tags, "moped") in {"yes", "designated", "only"}
    ):
        return "motorbike"
    return "mixed" if mode == "motorbike" else "car"


def _covered(tags: dict) -> bool | None:
    covered = _parse_bool(tags, "covered")
    if covered is not None:
        return covered
    if _tag(tags, "shelter") in {"yes", "true", "1"}:
        return True
    parking = _tag(tags, "parking")
    if parking in _COVERED_PARKING:
        return True
    if parking in _UNCOVERED_PARKING:
        return False
    return None


def _distance_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius = 6_371_000.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2) ** 2
    )
    return 2 * radius * math.asin(math.sqrt(a))


def _fallback_name(kind: str) -> str:
    if kind == "motorbike":
        return "Bãi đỗ xe máy"
    if kind == "car":
        return "Bãi đỗ ô tô"
    return "Bãi đỗ xe"


def build_parking_query(lat: float, lng: float, radius_m: int) -> str:
    around = f"around:{radius_m},{lat:.6f},{lng:.6f}"
    return (
        f"[out:json][timeout:{OVERPASS_QUERY_TIMEOUT_SECONDS}];\n"
        "(\n"
        f"  nwr({around})[amenity=parking];\n"
        f"  nwr({around})[amenity=motorcycle_parking];\n"
        ");\n"
        "out tags center 60;"
    )


def parse_parking_elements(
    elements: list,
    center_lat: float,
    center_lng: float,
    mode: str,
    radius_m: int = 500,
    limit: int = 5,
) -> list[dict]:
    candidates = []
    if not isinstance(elements, list):
        return []
    for element in elements:
        if not isinstance(element, dict):
            continue
        tags = element.get("tags")
        if not isinstance(tags, dict) or not _is_eligible(tags, mode):
            continue
        element_type = element.get("type")
        element_id = element.get("id")
        if not isinstance(element_type, str) or element_id is None:
            continue
        if element_type == "node":
            lat, lng = element.get("lat"), element.get("lon")
        else:
            center = element.get("center")
            lat = center.get("lat") if isinstance(center, dict) else None
            lng = (
                center.get("lon", center.get("lng"))
                if isinstance(center, dict)
                else None
            )
        if (
            not isinstance(lat, (int, float))
            or isinstance(lat, bool)
            or not isinstance(lng, (int, float))
            or isinstance(lng, bool)
            or not math.isfinite(lat)
            or not math.isfinite(lng)
            or not (-90 <= lat <= 90 and -180 <= lng <= 180)
        ):
            continue
        distance = _distance_meters(center_lat, center_lng, lat, lng)
        if distance > radius_m:
            continue
        kind = _kind(tags, mode)
        raw_name = tags.get("name") if isinstance(tags.get("name"), str) else ""
        name = raw_name.strip() or _fallback_name(kind)
        candidates.append(
            {
                "id": f"{element_type}/{element_id}",
                "name": name,
                "address": _address(tags),
                "latitude": lat,
                "longitude": lng,
                "distanceMeters": max(0, round(distance)),
                "kind": kind,
                "fee": _parse_bool(tags, "fee"),
                "covered": _covered(tags),
                "capacity": _parse_capacity(tags, mode),
                "_raw_name": raw_name.strip().lower(),
            }
        )

    candidates.sort(key=lambda item: (item["distanceMeters"], item["id"]))
    results: list[dict] = []
    for candidate in candidates:
        duplicate = False
        if candidate["_raw_name"]:
            for kept in results:
                if kept["_raw_name"] != candidate["_raw_name"]:
                    continue
                if _distance_meters(
                    kept["latitude"],
                    kept["longitude"],
                    candidate["latitude"],
                    candidate["longitude"],
                ) <= 50:
                    duplicate = True
                    break
        if duplicate:
            continue
        results.append(candidate)
        if len(results) >= limit:
            break
    for item in results:
        item.pop("_raw_name", None)
    return results


def _fetch_overpass_parking(query: str, timeout: float) -> dict:
    total_budget = max(float(timeout), OVERPASS_TOTAL_TIMEOUT_SECONDS)
    deadline = time.monotonic() + total_budget
    last_error: Exception | None = None
    headers = {
        "User-Agent": "Flushy-wc-finder/1.0 (Android app)",
        "Accept": "application/json",
    }
    for url in OVERPASS_MIRRORS:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        try:
            response = httpx.post(
                url,
                data={"data": query},
                headers=headers,
                timeout=min(float(timeout), remaining),
            )
            response.raise_for_status()
            data = response.json()
            if not isinstance(data, dict) or not isinstance(data.get("elements"), list):
                raise ValueError("invalid overpass payload")
            return data
        except (httpx.HTTPError, ValueError) as e:
            last_error = e
            log.warning(
                "parking Overpass mirror lỗi (%s): %s",
                url,
                type(e).__name__,
            )
    if last_error is not None:
        raise last_error
    raise httpx.TimeoutException("Overpass timeout")


def nearby_parking(
    lat: float,
    lng: float,
    mode: str,
    radius_m: int = 500,
    limit: int = 5,
    timeout: float = OVERPASS_TIMEOUT_SECONDS,
) -> list[dict]:
    if mode not in {"motorbike", "car"}:
        raise ValueError("unsupported parking mode")
    query = build_parking_query(lat, lng, radius_m)
    data = _fetch_overpass_parking(query, timeout)
    return parse_parking_elements(
        data["elements"], lat, lng, mode, radius_m=radius_m, limit=limit
    )
