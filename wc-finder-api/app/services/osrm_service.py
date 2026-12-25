import math

import httpx

OSRM_BASE = {
    "foot": "https://routing.openstreetmap.de/routed-foot/route/v1/foot/",
    "motorbike": "https://routing.openstreetmap.de/routed-car/route/v1/driving/",
    "car": "https://routing.openstreetmap.de/routed-car/route/v1/driving/",
}
OSRM_TIMEOUT_SECONDS = 8


def _finite_number(value) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _non_negative(value) -> bool:
    return _finite_number(value) and value >= 0


def _parse_point(lng, lat) -> dict | None:
    if not _finite_number(lng) or not _finite_number(lat):
        return None
    if not (-180 <= lng <= 180 and -90 <= lat <= 90):
        return None
    return {"latitude": float(lat), "longitude": float(lng)}


def _parse_step(step) -> dict | None:
    if not isinstance(step, dict):
        return None
    maneuver = step.get("maneuver")
    if not isinstance(maneuver, dict):
        return None
    mtype = maneuver.get("type")
    location = maneuver.get("location")
    if not isinstance(mtype, str) or not mtype:
        return None
    if not isinstance(location, (list, tuple)) or len(location) < 2:
        return None
    point = _parse_point(location[0], location[1])
    if point is None:
        return None
    distance = step.get("distance")
    duration = step.get("duration")
    if not _non_negative(distance) or not _non_negative(duration):
        return None
    parsed_maneuver = {"type": mtype, "location": point}
    modifier = maneuver.get("modifier")
    if isinstance(modifier, str):
        parsed_maneuver["modifier"] = modifier
    exit_number = maneuver.get("exit")
    if (
        isinstance(exit_number, int)
        and not isinstance(exit_number, bool)
        and exit_number > 0
    ):
        parsed_maneuver["exit"] = exit_number
    return {
        "name": step.get("name") if isinstance(step.get("name"), str) else "",
        "distanceMeters": distance,
        "durationSeconds": duration,
        "maneuver": parsed_maneuver,
    }


def _parse_route(data) -> dict | None:
    if not isinstance(data, dict):
        return None
    routes = data.get("routes")
    if not isinstance(routes, list) or not routes:
        return None
    route = routes[0]
    if not isinstance(route, dict):
        return None
    geometry = route.get("geometry")
    line = geometry.get("coordinates") if isinstance(geometry, dict) else None
    if not isinstance(line, list) or len(line) < 2:
        return None
    coords = []
    for pair in line:
        if not isinstance(pair, (list, tuple)) or len(pair) < 2:
            return None
        point = _parse_point(pair[0], pair[1])
        if point is None:
            return None
        coords.append(point)
    distance = route.get("distance")
    duration = route.get("duration")
    if not _non_negative(distance) or not _non_negative(duration):
        return None
    steps = []
    legs = route.get("legs")
    if isinstance(legs, list):
        for leg in legs:
            if not isinstance(leg, dict):
                continue
            raw_steps = leg.get("steps")
            if not isinstance(raw_steps, list):
                continue
            for raw_step in raw_steps:
                parsed = _parse_step(raw_step)
                if parsed is not None:
                    steps.append(parsed)
    return {
        "steps": steps,
        "coords": coords,
        "distanceMeters": distance,
        "durationSeconds": duration,
    }


def directions(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    mode: str = "foot",
    timeout: float = OSRM_TIMEOUT_SECONDS,
) -> dict | None:
    url = (
        OSRM_BASE[mode]
        + f"{origin_lng:.4f},{origin_lat:.4f};{dest_lng:.4f},{dest_lat:.4f}"
        + "?overview=full&geometries=geojson&steps=true"
    )
    response = httpx.get(url, timeout=timeout)
    response.raise_for_status()
    return _parse_route(response.json())
