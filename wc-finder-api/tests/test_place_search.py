"""Place-aware WC search + ward/landmarks context fields."""
from types import SimpleNamespace

import httpx

from app.api.routes import toilets as toilets_routes


def _resp(url: str, data, status_code: int = 200) -> httpx.Response:
    return httpx.Response(
        status_code, json=data, request=httpx.Request("GET", url))


def test_generic_queries_are_not_resolved_as_places():
    from app.services.place_search_service import is_generic_query

    for q in ("WC", "wc sạch", "nhà vệ sinh", "Công viên", "trạm xăng",
              "siêu thị", "trung tâm thương mại", "bến xe", "nhà vệ sinh công cộng"):
        assert is_generic_query(q) is True, q
    for q in ("Công Viên Tao Đàn", "Phường Bến Nghé", "Chợ Bến Thành"):
        assert is_generic_query(q) is False, q


def test_resolve_place_uses_goong_and_caches(monkeypatch):
    from app.services import goong_service, place_search_service

    cached = {}
    monkeypatch.setattr(place_search_service, "cache_get", lambda key: None)
    monkeypatch.setattr(
        place_search_service, "cache_set",
        lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl))
    monkeypatch.setattr(
        place_search_service, "get_settings",
        lambda: SimpleNamespace(GOONG_API_KEY="dummy"))
    monkeypatch.setattr(
        goong_service, "autocomplete",
        lambda q, api_key, lat=None, lng=None, timeout=10: {
            "predictions": [{"place_id": "p1", "description": "Công viên Tao Đàn"}]
        })
    monkeypatch.setattr(
        goong_service, "place_detail",
        lambda place_id, api_key, timeout=10: {
            "result": {
                "name": "Công viên Tao Đàn",
                "formatted_address": "Quận 1, TP. Hồ Chí Minh",
                "geometry": {"location": {"lat": 10.779, "lng": 106.692}},
            }
        })
    out = place_search_service.resolve_place("Công Viên Tao Đàn", 10.77, 106.70)
    assert out["name"] == "Công viên Tao Đàn"
    assert out["latitude"] == 10.779 and out["longitude"] == 106.692
    assert out["source"] == "GOONG"
    assert cached["ttl"] == place_search_service.PLACES_CACHE_TTL
    assert cached["value"] == out


def test_resolve_place_falls_back_to_nominatim(monkeypatch):
    from app.services import place_search_service

    monkeypatch.setattr(place_search_service, "cache_get", lambda key: None)
    monkeypatch.setattr(place_search_service, "cache_set", lambda *a, **k: None)
    monkeypatch.setattr(
        place_search_service, "get_settings",
        lambda: SimpleNamespace(GOONG_API_KEY=None))
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None, **kwargs):
        calls.append({"url": url, "params": params, "headers": headers})
        return _resp(url, [{
            "name": "Công viên Tao Đàn",
            "display_name": "Công viên Tao Đàn, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh",
            "lat": "10.779", "lon": "106.692",
        }])

    monkeypatch.setattr(place_search_service.httpx, "get", fake_get)
    out = place_search_service.resolve_place("Công Viên Tao Đàn", 10.77, 106.70)
    assert out["source"] == "NOMINATIM"
    assert out["latitude"] == 10.779
    assert calls and calls[0]["params"]["countrycodes"] == "vn"
    assert "Flushy-wc-finder" in calls[0]["headers"]["User-Agent"]


def test_resolve_place_rejects_unrelated_result(monkeypatch):
    from app.services import place_search_service

    monkeypatch.setattr(place_search_service, "cache_get", lambda key: None)
    monkeypatch.setattr(place_search_service, "cache_set", lambda *a, **k: None)
    monkeypatch.setattr(
        place_search_service, "get_settings",
        lambda: SimpleNamespace(GOONG_API_KEY=None))
    monkeypatch.setattr(
        place_search_service.httpx, "get",
        lambda *a, **k: _resp(
            place_search_service.NOMINATIM_URL,
            [{"name": "Chợ Bến Thành", "display_name": "Chợ Bến Thành, Quận 1",
              "lat": "10.77", "lon": "106.69"}],
        ))
    assert place_search_service.resolve_place("Công Viên Tao Đàn") is None


def test_nearby_resolves_place_radios(monkeypatch, client, db_override):
    captured = {}
    monkeypatch.setattr(toilets_routes, "cache_get", lambda key: None)
    monkeypatch.setattr(toilets_routes, "cache_set", lambda *a, **k: None)
    monkeypatch.setattr(
        toilets_routes, "resolve_places",
        lambda q, lat, lng: [{
            "name": "Công viên Tao Đàn", "address": "Quận 1, TP. Hồ Chí Minh",
            "latitude": 10.779, "longitude": 106.692, "source": "GOONG",
        }])

    def fake_with_total(db, lat, lng, radius, limit, *args, **kwargs):
        captured.update(lat=lat, lng=lng, q=kwargs.get("q"))
        return ([{
            "id": "00000000-0000-0000-0000-000000000001",
            "name": "WC Công viên", "toilet_type": "PARK",
            "address": "Công viên Tao Đàn", "ward": "Phường Bến Nghé",
            "landmarks": "Công viên Tao Đàn",
            "latitude": 10.779, "longitude": 106.692,
            "distance_meters": 25.0, "walking_minutes": 0.3,
            "is_free": True, "open_now": True, "rating": 4.5,
            "review_count": 2, "verification_status": "COMMUNITY_VERIFIED",
        }], 1)

    monkeypatch.setattr(toilets_routes, "search_nearby_with_total", fake_with_total)
    db_override(object())
    r = client.get("/api/v1/toilets/nearby", params={
        "lat": 10.70, "lng": 106.60, "q": "Công Viên Tao Đàn"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["place"]["name"] == "Công viên Tao Đàn"
    assert body["place"]["latitude"] == 10.779
    assert body["places"][0]["name"] == "Công viên Tao Đàn"
    assert body["items"][0]["ward"] == "Phường Bến Nghé"
    assert body["items"][0]["landmarks"] == "Công viên Tao Đàn"
    assert captured["lat"] == 10.779 and captured["lng"] == 106.692
    assert captured["q"] is None


def test_resolve_places_collects_same_name_and_dedupes(monkeypatch):
    from app.services import goong_service, place_search_service

    cached = {}
    monkeypatch.setattr(place_search_service, "cache_get", lambda key: None)
    monkeypatch.setattr(
        place_search_service, "cache_set",
        lambda key, value, ttl=0: cached.update(key=key, value=value, ttl=ttl))
    monkeypatch.setattr(
        place_search_service, "get_settings",
        lambda: SimpleNamespace(GOONG_API_KEY="dummy"))
    monkeypatch.setattr(
        goong_service, "autocomplete",
        lambda q, api_key, lat=None, lng=None, timeout=10: {
            "predictions": [
                {"place_id": "far", "description": "Chợ Bến Thành"},
                {"place_id": "near", "description": "Chợ Bến Thành, Quận 1"},
                {"place_id": "dup", "description": "Chợ Bến Thành"},
            ]
        })

    details = {
        "far": ("Chợ Bến Thành", "Quận 5, TP. Hồ Chí Minh", 10.756, 106.680),
        "near": ("Chợ Bến Thành", "Phường Bến Thành, Quận 1", 10.7725, 106.6980),
        "dup": ("Chợ Bến Thành", "Phường Bến Thành, Quận 1", 10.7726, 106.6981),
    }

    def fake_detail(place_id, api_key, timeout=10):
        name, address, lat, lng = details[place_id]
        return {"result": {
            "name": name,
            "formatted_address": address,
            "geometry": {"location": {"lat": lat, "lng": lng}},
        }}

    monkeypatch.setattr(goong_service, "place_detail", fake_detail)
    out = place_search_service.resolve_places("Chợ Bến Thành", 10.77, 106.70)
    assert [p["address"] for p in out] == [
        "Phường Bến Thành, Quận 1",
        "Quận 5, TP. Hồ Chí Minh",
    ]
    assert all(p["name"] == "Chợ Bến Thành" for p in out)
    assert cached["value"] == out
    assert cached["ttl"] == place_search_service.PLACES_CACHE_TTL


def test_resolve_places_falls_back_to_nominatim_multiple(monkeypatch):
    from app.services import place_search_service

    monkeypatch.setattr(place_search_service, "cache_get", lambda key: None)
    monkeypatch.setattr(place_search_service, "cache_set", lambda *a, **k: None)
    monkeypatch.setattr(
        place_search_service, "get_settings",
        lambda: SimpleNamespace(GOONG_API_KEY=None))
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None, **kwargs):
        calls.append({"url": url, "params": params, "headers": headers})
        return _resp(url, [
            {
                "name": "Chợ Bến Thành",
                "display_name": "Chợ Bến Thành, Quận 5, TP. Hồ Chí Minh",
                "lat": "10.756", "lon": "106.680",
            },
            {
                "name": "Chợ Bến Thành",
                "display_name": "Chợ Bến Thành, Phường Bến Thành, Quận 1",
                "lat": "10.7725", "lon": "106.698",
            },
            {
                "name": "Chợ Khác",
                "display_name": "Chợ Khác, Quận 3",
                "lat": "10.780", "lon": "106.690",
            },
        ])

    monkeypatch.setattr(place_search_service.httpx, "get", fake_get)
    out = place_search_service.resolve_places("Chợ Bến Thành", 10.77, 106.70)
    assert len(out) == 2
    assert out[0]["address"].startswith("Chợ Bến Thành, Phường Bến Thành")
    assert out[1]["latitude"] == 10.756
    assert calls[0]["params"]["countrycodes"] == "vn"
    assert calls[0]["params"]["limit"] == 5


def test_nearby_returns_multiple_places_and_honors_selection(
    monkeypatch, client, db_override
):
    captured = []
    places = [
        {
            "name": "Chợ Bến Thành", "address": "Phường Bến Thành, Quận 1",
            "latitude": 10.7725, "longitude": 106.6980, "source": "GOONG",
        },
        {
            "name": "Chợ Bến Thành", "address": "Quận 5, TP. Hồ Chí Minh",
            "latitude": 10.7560, "longitude": 106.6800, "source": "GOONG",
        },
    ]
    monkeypatch.setattr(toilets_routes, "cache_get", lambda key: None)
    monkeypatch.setattr(toilets_routes, "cache_set", lambda *a, **k: None)
    monkeypatch.setattr(
        toilets_routes, "resolve_places",
        lambda q, lat, lng: places)

    def fake_with_total(db, lat, lng, radius, limit, *args, **kwargs):
        captured.append({"lat": lat, "lng": lng, "q": kwargs.get("q")})
        return ([], 0)

    monkeypatch.setattr(toilets_routes, "search_nearby_with_total", fake_with_total)
    db_override(object())

    r = client.get("/api/v1/toilets/nearby", params={
        "lat": 10.77, "lng": 106.70, "q": "Chợ Bến Thành"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["places"]) == 2
    assert body["place"]["address"] == "Phường Bến Thành, Quận 1"
    assert captured[-1] == {"lat": 10.7725, "lng": 106.6980, "q": None}

    r = client.get("/api/v1/toilets/nearby", params={
        "lat": 10.77, "lng": 106.70, "q": "Chợ Bến Thành",
        "place_lat": 10.7560, "place_lng": 106.6800})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["places"]) == 2
    assert body["place"]["address"] == "Quận 5, TP. Hồ Chí Minh"
    assert captured[-1] == {"lat": 10.7560, "lng": 106.6800, "q": None}


def test_nearby_uses_selected_coords_when_resolution_empty(
    monkeypatch, client, db_override
):
    captured = {}
    monkeypatch.setattr(toilets_routes, "cache_get", lambda key: None)
    monkeypatch.setattr(toilets_routes, "cache_set", lambda *a, **k: None)
    monkeypatch.setattr(
        toilets_routes, "resolve_places",
        lambda q, lat, lng: [])

    def fake_with_total(db, lat, lng, radius, limit, *args, **kwargs):
        captured.update(lat=lat, lng=lng, q=kwargs.get("q"))
        return ([], 0)

    monkeypatch.setattr(toilets_routes, "search_nearby_with_total", fake_with_total)
    db_override(object())
    r = client.get("/api/v1/toilets/nearby", params={
        "lat": 10.77, "lng": 106.70, "q": "Chợ Bến Thành",
        "place_lat": 10.756, "place_lng": 106.68})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["place"]["latitude"] == 10.756
    assert body["place"]["source"] == "SELECTED"
    assert captured == {"lat": 10.756, "lng": 106.68, "q": None}


def test_sql_search_includes_ward_and_landmarks():
    from app.repositories import toilet_repository as repo

    for stmt in (repo.NEARBY_SQL, repo.NEARBY_SQL_WITH_TOTAL,
                 repo.COUNT_NEARBY_SQL, repo.ITEMS_BY_IDS_SQL):
        sql = str(stmt)
        assert "ward" in sql and "landmarks" in sql
    for stmt in (repo.NEARBY_SQL, repo.NEARBY_SQL_WITH_TOTAL,
                 repo.COUNT_NEARBY_SQL):
        sql = str(stmt)
        assert "ward ILIKE" in sql and "landmarks ILIKE" in sql


def test_importers_extract_ward_and_landmarks():
    from app.workers.osm_import import (
        build_upsert_record, build_wcway_record, map_tags,
    )
    from app.workers.google_maps_import import build_google_record

    mapped = map_tags({
        "name": "WC", "addr:ward": "Phường Bến Nghé",
        "addr:district": "Quận 1", "nearest_landmark": "Công viên Tao Đàn",
    })
    assert mapped["ward"] == "Phường Bến Nghé"
    assert mapped["landmarks"] == "Công viên Tao Đàn"

    osm_rec = build_upsert_record({
        "type": "node", "id": 1, "lat": 10.77, "lon": 106.70,
        "tags": {"name": "WC", "addr:district": "Phường Bến Nghé"},
    })
    assert osm_rec["ward"] == "Phường Bến Nghé"

    wc_rec = build_wcway_record({
        "id": "w1", "display_name": "WC Tao Đàn",
        "latitude": 10.779, "longitude": 106.692,
        "district": "Phường Bến Nghé", "subdistrict": "Khu phố 3",
        "city": "Thành phố Hồ Chí Minh",
        "nearest_landmark": "Công viên Tao Đàn",
        "nearest_station": "Ga Sài Gòn",
    })
    assert wc_rec["ward"] == "Phường Bến Nghé"
    assert "Công viên Tao Đàn" in wc_rec["landmarks"]

    gm_rec = build_google_record({
        "id": "g1", "ten": "WC Chợ Bến Thành",
        "dia_chi_google": "1 Đường A", "khu_vuc": "Phường Bến Thành",
        "tinh_thanh": "TP HCM", "toa_do": {"lat": 10.77, "lng": 106.70},
        "landmarks": "Chợ Bến Thành",
    })
    assert gm_rec["ward"] == "Phường Bến Thành"
    assert gm_rec["landmarks"] == "Chợ Bến Thành"
    assert gm_rec["address"] == "1 Đường A, Phường Bến Thành, TP HCM"
