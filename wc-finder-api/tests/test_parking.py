import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import overpass_service


PARKING_PARAMS = {
    "lat": 10.7769,
    "lng": 106.7009,
    "mode": "motorbike",
    "radius_m": 500,
}


def _overpass_response(url: str = overpass_service.OVERPASS_URL) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "elements": [
                {
                    "type": "node",
                    "id": 10,
                    "lat": 10.7775,
                    "lon": 106.7012,
                    "tags": {"amenity": "parking", "name": "Bãi đỗ Bến Thành"},
                }
            ]
        },
        request=httpx.Request("POST", url),
    )


def test_parse_parking_elements_filters_by_vehicle_and_enriches_tags():
    elements = [
        {
            "type": "node",
            "id": 1,
            "lat": 10.7774,
            "lon": 106.7010,
            "tags": {
                "amenity": "parking",
                "name": "  Bãi đỗ Bến Thành  ",
                "addr:housenumber": "12",
                "addr:street": "Lê Lợi",
                "addr:ward": "Bến Nghé",
                "fee": "yes",
                "covered": "no",
                "capacity": "80",
            },
        },
        {
            "type": "way",
            "id": 2,
            "center": {"lat": 10.7765, "lon": 106.7005},
            "tags": {
                "amenity": "motorcycle_parking",
                "name": "Giữ xe Lê Lợi",
                "fee": "no",
                "parking": "multi-storey",
                "capacity:motorcycles": "120",
            },
        },
        {
            "type": "node",
            "id": 3,
            "lat": 10.7761,
            "lon": 106.7002,
            "tags": {"amenity": "parking", "access": "private", "name": "Bãi nội bộ"},
        },
        {
            "type": "node",
            "id": 4,
            "lat": 10.7762,
            "lon": 106.7003,
            "tags": {"amenity": "parking", "motorcycle": "no", "name": "Chỉ ô tô"},
        },
        {
            "type": "node",
            "id": 5,
            "lat": 10.7763,
            "lon": 106.7004,
            "tags": {"amenity": "parking", "parking": "motorcycle", "name": "Chỉ xe máy"},
        },
    ]

    car_items = overpass_service.parse_parking_elements(elements, 10.7769, 106.7009, "car")
    car_names = [item["name"] for item in car_items]
    assert "Bãi đỗ Bến Thành" in car_names
    assert "Giữ xe Lê Lợi" not in car_names
    assert "Chỉ xe máy" not in car_names
    assert "Bãi nội bộ" not in car_names
    assert "Chỉ ô tô" in car_names

    first = car_items[0]
    assert first["id"] == "node/1"
    assert first["kind"] == "car"
    assert first["address"] == "12 Lê Lợi, Bến Nghé"
    assert first["fee"] is True
    assert first["covered"] is False
    assert first["capacity"] == 80
    assert isinstance(first["distanceMeters"], int)
    assert 55 <= first["distanceMeters"] <= 70

    bike_items = overpass_service.parse_parking_elements(elements, 10.7769, 106.7009, "motorbike")
    by_name = {item["name"]: item for item in bike_items}
    assert by_name["Giữ xe Lê Lợi"]["kind"] == "motorbike"
    assert by_name["Giữ xe Lê Lợi"]["fee"] is False
    assert by_name["Giữ xe Lê Lợi"]["covered"] is True
    assert by_name["Giữ xe Lê Lợi"]["capacity"] == 120
    assert by_name["Bãi đỗ Bến Thành"]["kind"] == "mixed"
    assert "Chỉ xe máy" in by_name
    assert "Chỉ ô tô" not in by_name
    assert "Bãi nội bộ" not in by_name
    assert [item["distanceMeters"] for item in bike_items] == sorted(
        item["distanceMeters"] for item in bike_items
    )


def test_parse_parking_elements_deduplicates_and_limits_results():
    n = 8
    elements = [
        {
            "type": "node",
            "id": 100 + i,
            "lat": 10.7769 + 0.0002 * (i + 1),
            "lon": 106.7009,
            "tags": {
                "amenity": "parking",
                "name": "Bãi đỗ trùng" if i < 2 else f"Bãi đỗ {i}",
            },
        }
        for i in range(n)
    ]
    # Một node trùng tên và trùng vị trí với phần tử đầu (từ OSM có cả node + way).
    elements.append(
        {
            "type": "way",
            "id": 900,
            "center": {"lat": 10.7771, "lon": 106.7009},
            "tags": {"amenity": "parking", "name": "Bãi đỗ trùng"},
        }
    )
    items = overpass_service.parse_parking_elements(elements, 10.7769, 106.7009, "car")
    assert len(items) == 5
    assert items[0]["name"] == "Bãi đỗ trùng"
    assert [item["name"] for item in items].count("Bãi đỗ trùng") == 1
    assert all(item["distanceMeters"] <= 500 for item in items)

    far = overpass_service.parse_parking_elements(
        [
            {
                "type": "node",
                "id": 1,
                "lat": 10.85,
                "lon": 106.7009,
                "tags": {"amenity": "parking"},
            }
        ],
        10.7769,
        106.7009,
        "car",
    )
    assert far == []


def test_parse_parking_elements_handles_missing_names_and_bad_data():
    items = overpass_service.parse_parking_elements(
        [
            {
                "type": "node",
                "id": 1,
                "lat": 10.777,
                "lon": 106.701,
                "tags": {"amenity": "motorcycle_parking"},
            },
            {
                "type": "way",
                "id": 2,
                "tags": {"amenity": "parking"},
            },
            {
                "type": "node",
                "id": 3,
                "lat": 999,
                "lon": 106.7,
                "tags": {"amenity": "parking"},
            },
            "junk",
        ],
        10.7769,
        106.7009,
        "motorbike",
    )
    assert len(items) == 1
    assert items[0]["name"] == "Bãi đỗ xe máy"
    assert items[0]["address"] is None
    assert items[0]["fee"] is None
    assert items[0]["covered"] is None
    assert items[0]["capacity"] is None


def test_overpass_nearby_parking_builds_query_and_parses_response(monkeypatch):
    calls = []

    def fake_post(url, data=None, headers=None, timeout=None):
        calls.append({"url": url, "data": data, "headers": headers, "timeout": timeout})
        return _overpass_response(url)

    monkeypatch.setattr(overpass_service.httpx, "post", fake_post)
    items = overpass_service.nearby_parking(10.7769, 106.7009, "car", radius_m=400)
    assert len(items) == 1
    assert items[0]["name"] == "Bãi đỗ Bến Thành"
    assert calls[0]["url"] == overpass_service.OVERPASS_URL
    assert "Accept" in calls[0]["headers"]
    query = calls[0]["data"]["data"]
    assert "around:400,10.776900,106.700900" in query
    assert "amenity=parking" in query
    assert "amenity=motorcycle_parking" in query
    assert "out tags center" in query
    assert calls[0]["timeout"] == overpass_service.OVERPASS_TIMEOUT_SECONDS


def test_overpass_nearby_parking_falls_back_to_next_mirror_on_connect_error(monkeypatch):
    calls = []

    def fake_post(url, data=None, headers=None, timeout=None):
        calls.append(url)
        if len(calls) == 1:
            raise httpx.ConnectError(
                "connection refused", request=httpx.Request("POST", url)
            )
        return _overpass_response(url)

    monkeypatch.setattr(overpass_service.httpx, "post", fake_post)
    items = overpass_service.nearby_parking(10.7769, 106.7009, "motorbike")
    assert len(items) == 1
    assert items[0]["name"] == "Bãi đỗ Bến Thành"
    assert calls == overpass_service.OVERPASS_MIRRORS[:2]


def test_overpass_nearby_parking_tries_all_mirrors_before_raising(monkeypatch):
    calls = []

    def fake_post(url, data=None, headers=None, timeout=None):
        calls.append(url)
        raise httpx.ConnectError("down", request=httpx.Request("POST", url))

    monkeypatch.setattr(overpass_service.httpx, "post", fake_post)
    with pytest.raises(httpx.ConnectError):
        overpass_service.nearby_parking(10.7769, 106.7009, "motorbike")
    assert calls == overpass_service.OVERPASS_MIRRORS


def test_overpass_nearby_parking_stops_after_total_budget(monkeypatch):
    from types import SimpleNamespace

    clock = [0.0]
    calls = []

    def fake_monotonic():
        return clock[0]

    def fake_post(url, data=None, headers=None, timeout=None):
        calls.append((url, timeout))
        clock[0] += timeout
        raise httpx.ReadTimeout("slow", request=httpx.Request("POST", url))

    monkeypatch.setattr(
        overpass_service, "time", SimpleNamespace(monotonic=fake_monotonic)
    )
    monkeypatch.setattr(overpass_service.httpx, "post", fake_post)
    with pytest.raises(httpx.ReadTimeout):
        overpass_service.nearby_parking(10.7769, 106.7009, "motorbike")
    assert calls == [
        (overpass_service.OVERPASS_MIRRORS[0], overpass_service.OVERPASS_TIMEOUT_SECONDS),
        (overpass_service.OVERPASS_MIRRORS[1], 2.5),
    ]


def test_parking_endpoint_cache_hit_skips_overpass(monkeypatch, auth_override):
    from app.api.routes import routing

    auth_override("u1")
    cached_payload = {
        "items": [{"id": "node/1", "name": "Bãi đỗ", "latitude": 10.777, "longitude": 106.701,
                   "distanceMeters": 10, "kind": "motorbike", "address": None,
                   "fee": None, "covered": None, "capacity": None}],
        "mode": "motorbike",
        "radiusMeters": 500,
        "source": "OpenStreetMap",
    }
    seen = {}
    monkeypatch.setattr(
        routing,
        "cache_get",
        lambda key: seen.setdefault("key", key) and cached_payload,
    )
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("cache hit must not write")
    )
    monkeypatch.setattr(
        overpass_service,
        "nearby_parking",
        lambda *a, **k: pytest.fail("cache hit must not call Overpass"),
    )
    response = TestClient(app).get("/api/v1/route/parking", params=PARKING_PARAMS)
    assert response.status_code == 200, response.text
    assert response.json() == cached_payload
    assert seen["key"] == routing.parking_nearby_key(10.7769, 106.7009, "motorbike", 500)


def test_parking_endpoint_cache_miss_queries_overpass_and_caches(monkeypatch, auth_override):
    from app.api.routes import routing

    auth_override("u1")
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    cached = {}
    monkeypatch.setattr(
        routing,
        "cache_set",
        lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl),
    )
    seen = {}

    def fake_nearby(lat, lng, mode, radius_m=500):
        seen.update(lat=lat, lng=lng, mode=mode, radius_m=radius_m)
        return [{
            "id": "node/1", "name": "Bãi đỗ", "address": None,
            "latitude": 10.777, "longitude": 106.701, "distanceMeters": 12,
            "kind": "car", "fee": True, "covered": False, "capacity": 20,
        }]

    monkeypatch.setattr(overpass_service, "nearby_parking", fake_nearby)
    response = TestClient(app).get(
        "/api/v1/route/parking",
        params={"lat": 10.77691, "lng": 106.70091, "mode": "car"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["items"][0]["name"] == "Bãi đỗ"
    assert body["mode"] == "car"
    assert body["radiusMeters"] == 500
    assert body["source"] == "OpenStreetMap"
    assert seen == {
        "lat": 10.7769,
        "lng": 106.7009,
        "mode": "car",
        "radius_m": 500,
    }
    assert cached["key"] == routing.parking_nearby_key(10.7769, 106.7009, "car", 500)
    assert cached["value"] == body
    assert cached["ttl"] == routing.PARKING_CACHE_TTL


@pytest.mark.parametrize("failure", ["http_500", "timeout", "connect_error", "bad_json"])
def test_parking_endpoint_upstream_failures_return_502_without_caching(
    monkeypatch, auth_override, failure
):
    from app.api.routes import routing

    auth_override("u1")
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("lỗi upstream không được cache")
    )

    def fake_post(url, data=None, headers=None, timeout=None):
        if failure == "http_500":
            return httpx.Response(500, text="boom", request=httpx.Request("POST", url))
        if failure == "timeout":
            raise httpx.ReadTimeout("slow", request=httpx.Request("POST", url))
        if failure == "connect_error":
            raise httpx.ConnectError("refused", request=httpx.Request("POST", url))
        return httpx.Response(
            200, json={"elements": "bad"}, request=httpx.Request("POST", url)
        )

    monkeypatch.setattr(overpass_service.httpx, "post", fake_post)
    response = TestClient(app).get("/api/v1/route/parking", params=PARKING_PARAMS)
    assert response.status_code == 502
    assert response.json()["detail"] == "Chưa tải được gợi ý bãi đỗ, thử lại sau"


def test_parking_endpoint_requires_auth_and_valid_params(auth_override):
    client = TestClient(app)
    assert client.get("/api/v1/route/parking", params=PARKING_PARAMS).status_code == 401
    auth_override("u1")
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "mode": "foot"}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "mode": "bicycle"}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "radius_m": 100}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "lat": 91}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "radius_m": 1501}
    ).status_code == 422
