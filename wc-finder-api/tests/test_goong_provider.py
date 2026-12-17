import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app


def _settings(**overrides):
    st = Settings(_env_file=None)
    st.MAP_PROVIDER = "goong"
    st.GOONG_API_KEY = "goong-test-key"
    st.GOOGLE_PLACES_API_KEY = "google-test-key"
    for key, value in overrides.items():
        setattr(st, key, value)
    return st


def _response(url: str, data: dict, status_code: int = 200) -> httpx.Response:
    return httpx.Response(
        status_code,
        json=data,
        request=httpx.Request("GET", url),
    )


def test_map_provider_defaults_to_google_and_normalizes_values():
    st = Settings(_env_file=None)
    assert st.MAP_PROVIDER == "google"
    assert st.GOONG_API_KEY is None
    assert Settings(_env_file=None, MAP_PROVIDER=" Goong ").MAP_PROVIDER == "goong"
    with pytest.raises(ValueError):
        Settings(_env_file=None, MAP_PROVIDER="mapbox")


def test_goong_autocomplete_uses_goong_endpoint_and_maps_response(
    monkeypatch, auth_override
):
    from app.api.routes import places
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(places, "get_settings", lambda: st)
    monkeypatch.setattr(places, "cache_get", lambda key: None)
    cached = {}
    monkeypatch.setattr(places, "cache_set", lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl))
    calls = []

    def fake_get(url, params=None, timeout=None, **kwargs):
        calls.append({"url": url, "params": params, "timeout": timeout})
        return _response(
            url,
            {
                "predictions": [
                    {
                        "description": "298 Ngọc Lâm, Bồ Đề, Hà Nội",
                        "place_id": "goong-place-id-1",
                        "structured_formatting": {
                            "main_text": "298 Ngọc Lâm",
                            "secondary_text": "Bồ Đề, Hà Nội",
                        },
                    },
                    {"description": "Thiếu place_id"},
                ]
            },
        )

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    c = TestClient(app)
    r = c.get(
        "/api/v1/places/autocomplete",
        params={"q": "298 Ngọc Lâm", "lat": 21.0278, "lng": 105.8342},
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "items": [
            {
                "placeId": "goong-place-id-1",
                "primary": "298 Ngọc Lâm",
                "secondary": "Bồ Đề, Hà Nội",
                "description": "298 Ngọc Lâm, Bồ Đề, Hà Nội",
            }
        ],
        "total": 1,
    }
    assert calls == [
        {
            "url": "https://rsapi.goong.io/v2/place/autocomplete",
            "params": {
                "input": "298 Ngọc Lâm",
                "location": "21.0278,105.8342",
                "api_key": "goong-test-key",
            },
            "timeout": 10,
        }
    ]
    assert cached["ttl"] > 0


def test_goong_eta_uses_distance_matrix_and_maps_results(monkeypatch, auth_override):
    from app.api.routes import routing
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(routing, "get_settings", lambda: st)
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    cached = {}
    monkeypatch.setattr(
        routing,
        "cache_set",
        lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl),
    )
    calls = []

    def fake_get(url, params=None, timeout=None, **kwargs):
        calls.append({"url": url, "params": params, "timeout": timeout})
        return _response(
            url,
            {
                "rows": [
                    {
                        "elements": [
                            {
                                "distance": {"text": "1.2 km", "value": 1200},
                                "duration": {"text": "4 phút", "value": 240},
                                "status": "OK",
                            },
                            {"status": "ZERO_RESULTS"},
                        ]
                    }
                ]
            },
        )

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    c = TestClient(app)
    r = c.get(
        "/api/v1/route/eta",
        params={
            "origin_lat": 21.0,
            "origin_lng": 105.8,
            "dests": "21.01,105.81;21.02,105.82",
        },
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "results": [
            {"eta_seconds": 240, "distance_meters": 1200, "traffic": False},
            None,
        ]
    }
    assert calls == [
        {
            "url": "https://rsapi.goong.io/v2/distancematrix",
            "params": {
                "origins": "21.0,105.8",
                "destinations": "21.01,105.81|21.02,105.82",
                "vehicle": "car",
                "api_key": "goong-test-key",
            },
            "timeout": 8,
        }
    ]
    assert cached["ttl"] == 45


def test_goong_place_detail_maps_response(monkeypatch, auth_override):
    from app.api.routes import places
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(places, "get_settings", lambda: st)
    monkeypatch.setattr(places, "cache_get", lambda key: None)
    cached = {}
    monkeypatch.setattr(
        places,
        "cache_set",
        lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl),
    )
    calls = []

    def fake_get(url, params=None, timeout=None, **kwargs):
        calls.append({"url": url, "params": params, "timeout": timeout})
        return _response(
            url,
            {
                "status": "OK",
                "result": {
                    "place_id": "goong-place-id-1",
                    "name": "298 Ngọc Lâm",
                    "formatted_address": "298 Ngọc Lâm, Bồ Đề, Hà Nội",
                    "geometry": {"location": {"lat": 21.048178, "lng": 105.876877}},
                },
            },
        )

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    c = TestClient(app)
    r = c.get("/api/v1/places/goong-place-id-1")
    assert r.status_code == 200, r.text
    assert r.json() == {
        "placeId": "goong-place-id-1",
        "name": "298 Ngọc Lâm",
        "address": "298 Ngọc Lâm, Bồ Đề, Hà Nội",
        "latitude": 21.048178,
        "longitude": 105.876877,
    }
    assert calls == [
        {
            "url": "https://rsapi.goong.io/v2/place/detail",
            "params": {"place_id": "goong-place-id-1", "api_key": "goong-test-key"},
            "timeout": 10,
        }
    ]
    assert cached["ttl"] > 0


def test_goong_route_traffic_uses_single_directions_call(monkeypatch, auth_override):
    from app.api.routes import routing
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(routing, "get_settings", lambda: st)
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    cached = {}
    monkeypatch.setattr(
        routing,
        "cache_set",
        lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl),
    )
    calls = []

    def fake_get(url, params=None, timeout=None, **kwargs):
        calls.append({"url": url, "params": params, "timeout": timeout})
        return _response(
            url,
            {
                "status": "OK",
                "routes": [
                    {
                        "legs": [
                            {
                                "distance": {"value": 5400},
                                "duration": {"value": 900},
                            }
                        ]
                    }
                ],
            },
        )

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    c = TestClient(app)
    r = c.get(
        "/api/v1/route/traffic",
        params={
            "points": "21.0,105.8;21.01,105.81;21.02,105.82;21.03,105.83",
        },
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "legs": [
            {
                "ratio": None,
                "level": None,
                "eta_seconds": 900,
                "distance_meters": 5400,
            },
            None,
            None,
        ]
    }
    assert calls == [
        {
            "url": "https://rsapi.goong.io/v2/direction",
            "params": {
                "origin": "21.0,105.8",
                "destination": "21.03,105.83",
                "vehicle": "car",
                "api_key": "goong-test-key",
            },
            "timeout": 8,
        }
    ]
    assert cached["ttl"] == 45


def test_goong_place_detail_accepts_padded_place_id(monkeypatch, auth_override):
    from app.api.routes import places
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(places, "get_settings", lambda: st)
    monkeypatch.setattr(places, "cache_get", lambda key: None)
    monkeypatch.setattr(places, "cache_set", lambda key, value, ttl=0: None)
    pid = "Hobn8WqBW6rsKtKq2xlqDBt5XA==.ZXhwYW5kMA=="

    def fake_get(url, params=None, timeout=None, **kwargs):
        assert params["place_id"] == pid
        return _response(
            url,
            {
                "status": "OK",
                "result": {
                    "place_id": pid,
                    "name": "X",
                    "formatted_address": "Y",
                    "geometry": {"location": {"lat": 21.0, "lng": 105.8}},
                },
            },
        )

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get(f"/api/v1/places/{pid}")
    assert r.status_code == 200, r.text
    assert r.json()["placeId"] == pid


def test_goong_autocomplete_upstream_status_error_returns_502(
    monkeypatch, auth_override
):
    from app.api.routes import places
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(places, "get_settings", lambda: st)
    monkeypatch.setattr(places, "cache_get", lambda key: None)
    cached = []
    monkeypatch.setattr(
        places, "cache_set", lambda key, value, ttl=0: cached.append((key, value))
    )

    def fake_get(url, params=None, timeout=None, **kwargs):
        return _response(
            url, {"status": "INVALID_ARGUMENT", "error_message": "Bad key"}
        )

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get(
        "/api/v1/places/autocomplete", params={"q": "Ngọc Lâm"}
    )
    assert r.status_code == 502
    assert r.json()["detail"] == "Goong: INVALID_ARGUMENT"
    assert cached == []


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("/api/v1/places/autocomplete", {"q": "Ngọc Lâm"}),
        ("/api/v1/places/goong-place-id-1", None),
        (
            "/api/v1/route/eta",
            {"origin_lat": 21.0, "origin_lng": 105.8, "dests": "21.01,105.81"},
        ),
        (
            "/api/v1/route/traffic",
            {"points": "21.0,105.8;21.01,105.81"},
        ),
    ],
)
def test_goong_missing_api_key_returns_503(
    monkeypatch, auth_override, path, params
):
    from app.api.routes import places, routing
    from app.services import goong_service

    auth_override("u1")
    st = _settings(GOONG_API_KEY=None)
    monkeypatch.setattr(places, "get_settings", lambda: st)
    monkeypatch.setattr(routing, "get_settings", lambda: st)
    monkeypatch.setattr(places, "cache_get", lambda key: None)
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        goong_service.httpx,
        "get",
        lambda *a, **k: pytest.fail("không được gọi Goong khi thiếu key"),
    )
    r = TestClient(app).get(path, params=params)
    assert r.status_code == 503
    assert r.json()["detail"] == "Chưa cấu hình GOONG_API_KEY trên server"


def test_goong_place_detail_not_found_returns_404(monkeypatch, auth_override):
    from app.api.routes import places
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(places, "get_settings", lambda: st)
    monkeypatch.setattr(places, "cache_get", lambda key: None)
    monkeypatch.setattr(
        places, "cache_set", lambda *a, **k: pytest.fail("không cache khi lỗi")
    )

    def fake_get(url, params=None, timeout=None, **kwargs):
        return _response(url, {"status": "NOT_FOUND"}, status_code=404)

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get("/api/v1/places/missing-place")
    assert r.status_code == 404
    assert r.json()["detail"] == "place not found"


def test_goong_route_eta_status_error_returns_502(monkeypatch, auth_override):
    from app.api.routes import routing
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(routing, "get_settings", lambda: st)
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("không cache khi lỗi")
    )

    def fake_get(url, params=None, timeout=None, **kwargs):
        return _response(url, {"status": "INVALID_ARGUMENT"})

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get(
        "/api/v1/route/eta",
        params={
            "origin_lat": 21.0,
            "origin_lng": 105.8,
            "dests": "21.01,105.81",
        },
    )
    assert r.status_code == 502
    assert r.json()["detail"] == "Goong: INVALID_ARGUMENT"


def test_goong_route_traffic_without_routes_returns_502(monkeypatch, auth_override):
    from app.api.routes import routing
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(routing, "get_settings", lambda: st)
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("không cache khi lỗi")
    )

    def fake_get(url, params=None, timeout=None, **kwargs):
        return _response(url, {"status": "OK", "routes": []})

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get(
        "/api/v1/route/traffic",
        params={"points": "21.0,105.8;21.01,105.81"},
    )
    assert r.status_code == 502
    assert r.json()["detail"] == "Goong: no routes"


@pytest.mark.parametrize(
    ("path", "params", "detail"),
    [
        (
            "/api/v1/route/eta",
            {
                "origin_lat": 21.0,
                "origin_lng": 105.8,
                "dests": "21.01,105.81",
            },
            "Không gọi được Goong Distance Matrix",
        ),
        (
            "/api/v1/route/traffic",
            {"points": "21.0,105.8;21.01,105.81"},
            "Không gọi được Goong Directions",
        ),
    ],
)
def test_goong_routing_upstream_http_error_returns_502(
    monkeypatch, auth_override, path, params, detail
):
    from app.api.routes import routing
    from app.services import goong_service

    auth_override("u1")
    st = _settings()
    monkeypatch.setattr(routing, "get_settings", lambda: st)
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(
        routing, "cache_set", lambda *a, **k: pytest.fail("không cache khi lỗi")
    )

    def fake_get(url, params=None, timeout=None, **kwargs):
        return _response(url, {"error": "boom"}, status_code=500)

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get(path, params=params)
    assert r.status_code == 502
    assert r.json()["detail"] == detail


def test_google_provider_keeps_google_places_autocomplete(
    monkeypatch, auth_override
):
    from app.api.routes import places

    auth_override("u1")
    st = _settings(MAP_PROVIDER="google")
    monkeypatch.setattr(places, "get_settings", lambda: st)
    monkeypatch.setattr(places, "cache_get", lambda key: None)
    monkeypatch.setattr(places, "cache_set", lambda key, value, ttl=0: None)
    calls = []

    def fake_post(url, json=None, headers=None, timeout=None, **kwargs):
        calls.append({"url": url, "json": json, "headers": headers, "timeout": timeout})
        return _response(
            url,
            {
                "suggestions": [
                    {
                        "placePrediction": {
                            "placeId": "g1",
                            "structuredFormat": {
                                "mainText": {"text": "A"},
                                "secondaryText": {"text": "B"},
                            },
                            "text": {"text": "A, B"},
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(places.httpx, "post", fake_post)
    r = TestClient(app).get(
        "/api/v1/places/autocomplete", params={"q": "Ngọc Lâm"}
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "items": [
            {"placeId": "g1", "primary": "A", "secondary": "B", "description": "A, B"}
        ],
        "total": 1,
    }
    assert calls == [
        {
            "url": "https://places.googleapis.com/v1/places:autocomplete",
            "json": {"input": "Ngọc Lâm", "languageCode": "vi"},
            "headers": {"X-Goog-Api-Key": "google-test-key"},
            "timeout": 10,
        }
    ]


def test_google_provider_keeps_google_route_eta(monkeypatch, auth_override):
    from app.api.routes import routing

    auth_override("u1")
    st = _settings(MAP_PROVIDER="google")
    monkeypatch.setattr(routing, "get_settings", lambda: st)
    monkeypatch.setattr(routing, "cache_get", lambda key: None)
    monkeypatch.setattr(routing, "cache_set", lambda key, value, ttl=0: None)
    calls = []

    def fake_get(url, params=None, timeout=None, **kwargs):
        calls.append({"url": url, "params": params, "timeout": timeout})
        return _response(
            url,
            {
                "status": "OK",
                "rows": [
                    {
                        "elements": [
                            {
                                "status": "OK",
                                "distance": {"value": 2500},
                                "duration": {"value": 300},
                                "duration_in_traffic": {"value": 360},
                            }
                        ]
                    }
                ],
            },
        )

    monkeypatch.setattr(routing.httpx, "get", fake_get)
    r = TestClient(app).get(
        "/api/v1/route/eta",
        params={
            "origin_lat": 21.0,
            "origin_lng": 105.8,
            "dests": "21.01,105.81",
        },
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "results": [
            {"eta_seconds": 360, "distance_meters": 2500, "traffic": True}
        ]
    }
    assert calls == [
        {
            "url": "https://maps.googleapis.com/maps/api/distancematrix/json",
            "params": {
                "origins": "21.0,105.8",
                "destinations": "21.01,105.81",
                "mode": "driving",
                "departure_time": "now",
                "language": "vi",
                "key": "google-test-key",
            },
            "timeout": 8,
        }
    ]


def test_httpx_log_filter_redacts_query_secrets():
    import logging

    from app.main import _RedactQuerySecrets

    rec = logging.LogRecord(
        "httpx",
        logging.INFO,
        __file__,
        1,
        'HTTP Request: %s %s "%s %d %s"',
        (
            "GET",
            "https://rsapi.goong.io/v2/direction?origin=1,2&api_key=SECRET&vehicle=car",
            "HTTP/1.1",
            200,
            "OK",
        ),
        None,
    )
    assert _RedactQuerySecrets().filter(rec) is True
    msg = rec.getMessage()
    assert "SECRET" not in msg
    assert "api_key=***" in msg
    assert "vehicle=car" in msg
    assert any(
        isinstance(f, _RedactQuerySecrets)
        for f in logging.getLogger("httpx").filters
    )
