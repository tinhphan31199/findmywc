import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app


def _settings(**overrides):
    st = Settings(_env_file=None)
    st.GOONG_API_KEY = "goong-test-key"
    for key, value in overrides.items():
        setattr(st, key, value)
    return st


def _response(url: str, data: dict, status_code: int = 200) -> httpx.Response:
    return httpx.Response(
        status_code,
        json=data,
        request=httpx.Request("GET", url),
    )


def test_settings_has_no_google_maps_provider_config():
    st = Settings(_env_file=None)
    assert not hasattr(st, "MAP_PROVIDER")
    assert not hasattr(st, "GOOGLE_PLACES_API_KEY")
    assert st.GOONG_API_KEY is None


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
            {"eta_seconds": 240, "distance_meters": 1200},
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


def test_goong_reverse_geocode_uses_geocode_endpoint(monkeypatch, auth_override):
    """`/places/reverse` phải tới Geocode V2 chứ không bị `/{place_id}` nuốt."""
    from app.api.routes import places
    from app.core.cache import places_reverse_key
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
                "results": [
                    {
                        "formatted_address": "298 Ngọc Lâm, Bồ Đề, Hà Nội",
                        "geometry": {
                            "location": {"lat": 21.048178, "lng": 105.876877}
                        },
                    }
                ],
            },
        )

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get(
        "/api/v1/places/reverse", params={"lat": 21.0481, "lng": 105.8768}
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "name": "298 Ngọc Lâm, Bồ Đề, Hà Nội",
        "address": "298 Ngọc Lâm, Bồ Đề, Hà Nội",
        "latitude": 21.048178,
        "longitude": 105.876877,
    }
    assert calls == [
        {
            "url": "https://rsapi.goong.io/v2/geocode",
            "params": {
                "api_key": "goong-test-key",
                "latlng": "21.0481,105.8768",
            },
            "timeout": 10,
        }
    ]
    assert cached["key"] == places_reverse_key(21.0481, 105.8768)
    assert cached["ttl"] > 0


@pytest.mark.parametrize(
    ("status", "results"),
    [
        ("OK", []),
        ("ZERO_RESULTS", None),
    ],
)
def test_goong_reverse_geocode_empty_returns_404(
    monkeypatch, auth_override, status, results
):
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
        return _response(url, {"status": status, "results": results})

    monkeypatch.setattr(goong_service.httpx, "get", fake_get)
    r = TestClient(app).get(
        "/api/v1/places/reverse", params={"lat": 1.0, "lng": 1.0}
    )
    assert r.status_code == 404, r.text
    assert r.json()["detail"] == "không phân giải được toạ độ"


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
        ("/api/v1/places/reverse", {"lat": 21.0, "lng": 105.8}),
        (
            "/api/v1/route/eta",
            {"origin_lat": 21.0, "origin_lng": 105.8, "dests": "21.01,105.81"},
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


def test_route_traffic_endpoint_removed():
    c = TestClient(app)
    r = c.get(
        "/api/v1/route/traffic",
        params={"points": "21.0,105.8;21.01,105.81"},
    )
    assert r.status_code == 404


def test_no_google_maps_provider_code_left():
    from pathlib import Path

    from app.api.routes import places, routing
    from app.core import config
    from app.services import goong_service

    for mod in (places, routing):
        assert not hasattr(mod, "_api_key")
    for attr in ("DISTANCE_MATRIX_URL", "DIRECTIONS_URL", "route_traffic"):
        assert not hasattr(routing, attr)
    assert not hasattr(goong_service, "directions")
    for mod in (places, routing, goong_service, config):
        src = Path(mod.__file__).read_text(encoding="utf-8")
        assert "googleapis.com" not in src
        assert "GOOGLE_PLACES_API_KEY" not in src
        assert "MAP_PROVIDER" not in src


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
