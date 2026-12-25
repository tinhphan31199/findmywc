import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app

ROUTE_PARAMS = {
    "origin_lat": 10.00001,
    "origin_lng": 106.00001,
    "dest_lat": 10.00149,
    "dest_lng": 106.00149,
    "mode": "motorbike",
}


def _osrm_response(url: str = "https://routing.openstreetmap.de/test") -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "code": "Ok",
            "routes": [
                {
                    "distance": 220,
                    "duration": 180,
                    "geometry": {
                        "coordinates": [
                            [106.00001, 10.00001],
                            [106.0008, 10.0007],
                            [106.00149, 10.00149],
                        ]
                    },
                    "legs": [
                        {
                            "steps": [
                                {
                                    "name": "Đường A",
                                    "distance": 111,
                                    "duration": 90,
                                    "maneuver": {
                                        "type": "depart",
                                        "location": [106.00001, 10.00001],
                                    },
                                },
                                {
                                    "name": "Đường B",
                                    "distance": 109,
                                    "duration": 90,
                                    "maneuver": {
                                        "type": "turn",
                                        "modifier": "right",
                                        "location": [106.0008, 10.0007],
                                    },
                                },
                                {
                                    "name": "",
                                    "distance": 0,
                                    "duration": 0,
                                    "maneuver": {
                                        "type": "arrive",
                                        "location": [106.00149, 10.00149],
                                    },
                                },
                            ]
                        }
                    ],
                }
            ],
        },
        request=httpx.Request("GET", url),
    )


def _expected_route() -> dict:
    return {
        "steps": [
            {
                "name": "Đường A",
                "distanceMeters": 111,
                "durationSeconds": 90,
                "maneuver": {
                    "type": "depart",
                    "location": {"latitude": 10.00001, "longitude": 106.00001},
                },
            },
            {
                "name": "Đường B",
                "distanceMeters": 109,
                "durationSeconds": 90,
                "maneuver": {
                    "type": "turn",
                    "modifier": "right",
                    "location": {"latitude": 10.0007, "longitude": 106.0008},
                },
            },
            {
                "name": "",
                "distanceMeters": 0,
                "durationSeconds": 0,
                "maneuver": {
                    "type": "arrive",
                    "location": {"latitude": 10.00149, "longitude": 106.00149},
                },
            },
        ],
        "coords": [
            {"latitude": 10.00001, "longitude": 106.00001},
            {"latitude": 10.0007, "longitude": 106.0008},
            {"latitude": 10.00149, "longitude": 106.00149},
        ],
        "distanceMeters": 220,
        "durationSeconds": 180,
    }


def test_directions_cache_hit_skips_osrm(monkeypatch, auth_override):
    from app.api.routes import routing
    from app.services import osrm_service

    auth_override("u1")
    seen = {}
    cached = _expected_route()

    def fake_cache_get(key):
        seen["key"] = key
        return cached

    monkeypatch.setattr(routing, "cache_get", fake_cache_get)
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("cache hit must not write")
    )
    monkeypatch.setattr(
        osrm_service.httpx, "get", lambda *a, **k: pytest.fail("cache hit must not call OSRM")
    )

    response = TestClient(app).get("/api/v1/route/directions", params=ROUTE_PARAMS)

    assert response.status_code == 200, response.text
    assert response.json() == cached
    assert seen["key"] == routing.directions_cache_key(
        10.0, 106.0, 10.0015, 106.0015, "motorbike"
    )


def test_directions_cache_miss_fetches_osrm_and_caches_normalized_route(
    monkeypatch, auth_override
):
    from app.api.routes import routing
    from app.services import osrm_service

    auth_override("u1")
    calls = []

    def fake_get(url, timeout=None, **kwargs):
        calls.append({"url": url, "timeout": timeout})
        return _osrm_response(url)

    cached = {}
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        routing,
        "cache_set",
        lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl),
    )
    monkeypatch.setattr(osrm_service.httpx, "get", fake_get)

    response = TestClient(app).get("/api/v1/route/directions", params=ROUTE_PARAMS)

    assert response.status_code == 200, response.text
    assert response.json() == _expected_route()
    assert calls == [
        {
            "url": (
                "https://routing.openstreetmap.de/routed-car/route/v1/driving/"
                "106.0000,10.0000;106.0015,10.0015"
                "?overview=full&geometries=geojson&steps=true"
            ),
            "timeout": 8,
        }
    ]
    assert cached["key"] == routing.directions_cache_key(
        10.0, 106.0, 10.0015, 106.0015, "motorbike"
    )
    assert cached["value"] == _expected_route()
    assert cached["ttl"] == routing.DIRECTIONS_CACHE_TTL
    assert cached["ttl"] > 0


@pytest.mark.parametrize(
    ("mode", "path"),
    [
        ("foot", "/routed-foot/route/v1/foot/"),
        ("motorbike", "/routed-car/route/v1/driving/"),
        ("car", "/routed-car/route/v1/driving/"),
    ],
)
def test_directions_uses_the_profile_for_each_mode(monkeypatch, auth_override, mode, path):
    from app.api.routes import routing
    from app.services import osrm_service

    auth_override("u1")
    calls = []
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(routing, "cache_set", lambda *a, **k: None)

    def fake_get(url, timeout=None, **kwargs):
        calls.append(url)
        return _osrm_response(url)

    monkeypatch.setattr(osrm_service.httpx, "get", fake_get)
    response = TestClient(app).get(
        "/api/v1/route/directions",
        params={
            "origin_lat": 10.0,
            "origin_lng": 106.0,
            "dest_lat": 10.001,
            "dest_lng": 106.001,
            "mode": mode,
        },
    )
    assert response.status_code == 200, response.text
    assert path in calls[0]


def test_directions_cache_key_normalizes_coordinates_and_separates_modes():
    from app.core.cache import directions_cache_key

    nearby = directions_cache_key(10.00001, 106.00001, 10.00149, 106.00149, "foot")
    assert nearby == directions_cache_key(10.00002, 106.00002, 10.00151, 106.00151, "foot")
    assert nearby.startswith("route:directions:foot:")
    assert nearby != directions_cache_key(
        10.00001, 106.00001, 10.00149, 106.00149, "motorbike"
    )
    # Origin và destination đổi chỗ là lộ trình khác (đường một chiều, quay đầu...).
    assert nearby != directions_cache_key(
        10.00149, 106.00149, 10.00001, 106.00001, "foot"
    )


@pytest.mark.parametrize(
    "failure",
    ["http_500", "timeout"],
)
def test_directions_upstream_failures_return_502_without_caching(
    monkeypatch, auth_override, failure
):
    from app.api.routes import routing
    from app.services import osrm_service

    auth_override("u1")
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("lỗi upstream không được cache")
    )

    def fake_get(url, timeout=None, **kwargs):
        if failure == "http_500":
            return httpx.Response(
                500,
                json={"message": "boom"},
                request=httpx.Request("GET", url),
            )
        raise httpx.ReadTimeout("slow upstream", request=httpx.Request("GET", url))

    monkeypatch.setattr(osrm_service.httpx, "get", fake_get)
    response = TestClient(app).get("/api/v1/route/directions", params=ROUTE_PARAMS)
    assert response.status_code == 502
    assert response.json()["detail"] == "Không tính được lộ trình, thử lại sau"


@pytest.mark.parametrize(
    "payload",
    [
        {"code": "NoRoute", "routes": []},
        {"code": "Ok", "routes": [{"distance": 1, "duration": 1}]},
        {
            "code": "Ok",
            "routes": [
                {
                    "distance": 220,
                    "duration": 180,
                    "geometry": {"coordinates": [[106.0, 10.0]]},
                }
            ],
        },
    ],
)
def test_directions_invalid_osrm_payload_returns_502_without_caching(
    monkeypatch, auth_override, payload
):
    from app.api.routes import routing
    from app.services import osrm_service

    auth_override("u1")
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("payload lỗi không được cache")
    )
    monkeypatch.setattr(
        osrm_service.httpx,
        "get",
        lambda url, timeout=None, **kwargs: httpx.Response(
            200,
            json=payload,
            request=httpx.Request("GET", url),
        ),
    )
    response = TestClient(app).get("/api/v1/route/directions", params=ROUTE_PARAMS)
    assert response.status_code == 502
    assert response.json()["detail"] == "Không tính được lộ trình, thử lại sau"


def test_directions_skips_malformed_steps_but_keeps_valid_route(monkeypatch, auth_override):
    from app.api.routes import routing
    from app.services import osrm_service

    auth_override("u1")
    payload = {
        "code": "Ok",
        "routes": [
            {
                "distance": 220,
                "duration": 180,
                "geometry": {
                    "coordinates": [[106.0, 10.0], [106.001, 10.001]]
                },
                "legs": [
                    {
                        "steps": [
                            {"maneuver": {"type": "turn"}},
                            {
                                "name": "Hợp lệ",
                                "distance": 50,
                                "duration": 30,
                                "maneuver": {
                                    "type": "turn",
                                    "modifier": "left",
                                    "location": [106.0005, 10.0005],
                                },
                            },
                            {
                                "name": "Sai",
                                "distance": -1,
                                "duration": 10,
                                "maneuver": {
                                    "type": "turn",
                                    "location": [106.0006, 10.0006],
                                },
                            },
                        ]
                    }
                ],
            }
        ],
    }
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(routing, "cache_set", lambda *a, **k: None)
    monkeypatch.setattr(
        osrm_service.httpx,
        "get",
        lambda url, timeout=None, **kwargs: httpx.Response(
            200,
            json=payload,
            request=httpx.Request("GET", url),
        ),
    )
    response = TestClient(app).get("/api/v1/route/directions", params=ROUTE_PARAMS)
    assert response.status_code == 200, response.text
    assert response.json()["steps"] == [
        {
            "name": "Hợp lệ",
            "distanceMeters": 50,
            "durationSeconds": 30,
            "maneuver": {
                "type": "turn",
                "modifier": "left",
                "location": {"latitude": 10.0005, "longitude": 106.0005},
            },
        }
    ]


def test_directions_requires_auth_and_valid_parameters():
    client = TestClient(app)
    unauthenticated = client.get("/api/v1/route/directions", params=ROUTE_PARAMS)
    assert unauthenticated.status_code == 401
    invalid = client.get(
        "/api/v1/route/directions",
        params={**ROUTE_PARAMS, "mode": "bicycle"},
    )
    assert invalid.status_code in (401, 422)
    out_of_range = client.get(
        "/api/v1/route/directions",
        params={**ROUTE_PARAMS, "origin_lat": 91},
    )
    assert out_of_range.status_code in (401, 422)


def test_directions_rejects_invalid_parameters_when_authenticated(auth_override):
    auth_override("u1")
    client = TestClient(app)
    assert client.get(
        "/api/v1/route/directions",
        params={**ROUTE_PARAMS, "mode": "bicycle"},
    ).status_code == 422
    assert client.get(
        "/api/v1/route/directions",
        params={**ROUTE_PARAMS, "dest_lng": 181},
    ).status_code == 422
