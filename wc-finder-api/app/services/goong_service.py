import httpx

GOONG_BASE_URL = "https://rsapi.goong.io/v2"
GOONG_AUTOCOMPLETE_URL = f"{GOONG_BASE_URL}/place/autocomplete"
GOONG_DETAIL_URL = f"{GOONG_BASE_URL}/place/detail"
GOONG_DISTANCE_MATRIX_URL = f"{GOONG_BASE_URL}/distancematrix"
GOONG_GEOCODE_URL = f"{GOONG_BASE_URL}/geocode"


def geocode(
    api_key: str,
    address: str | None = None,
    latlng: str | None = None,
    timeout: float = 10,
) -> dict:
    """Goong Geocode V2. `latlng="lat,lng"` để nghịch, ngược lại `address` thuận.

    Autocomplete không trả toạ độ nên đây là nguồn duy nhất dịch qua lại giữa
    địa chỉ và toạ độ.
    """
    params = {"api_key": api_key}
    params["latlng" if latlng else "address"] = latlng or address
    resp = httpx.get(GOONG_GEOCODE_URL, params=params, timeout=timeout)
    resp.raise_for_status()
    return resp.json()


def autocomplete(
    q: str,
    api_key: str,
    lat: float | None = None,
    lng: float | None = None,
    timeout: float = 10,
) -> dict:
    params = {"input": q, "api_key": api_key}
    if lat is not None and lng is not None:
        params["location"] = f"{lat},{lng}"
    resp = httpx.get(GOONG_AUTOCOMPLETE_URL, params=params, timeout=timeout)
    resp.raise_for_status()
    return resp.json()


def place_detail(place_id: str, api_key: str, timeout: float = 10) -> dict:
    resp = httpx.get(
        GOONG_DETAIL_URL,
        params={"place_id": place_id, "api_key": api_key},
        timeout=timeout,
    )
    resp.raise_for_status()
    return resp.json()


def distance_matrix(
    origin: str,
    destinations: str,
    api_key: str,
    vehicle: str = "car",
    timeout: float = 8,
) -> dict:
    resp = httpx.get(
        GOONG_DISTANCE_MATRIX_URL,
        params={
            "origins": origin,
            "destinations": destinations,
            "vehicle": vehicle,
            "api_key": api_key,
        },
        timeout=timeout,
    )
    resp.raise_for_status()
    return resp.json()
