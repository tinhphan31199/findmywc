# RED: failing tests for OSM city worker (area filter)
def test_overpass_mirrors_include_independent_fallback():
    from app.workers.osm_import import OVERPASS_MIRRORS

    france = "https://overpass.openstreetmap.fr/api/interpreter"
    assert OVERPASS_MIRRORS[0] == "https://overpass-api.de/api/interpreter"
    assert france in OVERPASS_MIRRORS
    assert OVERPASS_MIRRORS.index(france) < OVERPASS_MIRRORS.index(
        "https://overpass.private.coffee/api/interpreter"
    )


def test_build_area_query_contains_area_id():
    from app.workers.osm_import import build_area_query
    q = build_area_query(3602091321)
    assert "3602091321" in q
    assert "amenity" in q
    assert "toilets" in q
    assert "out center" in q


def test_build_area_query_fuel_only():
    from app.workers.osm_import import build_area_query
    q = build_area_query(3602091321, only="fuel")
    assert 'amenity"="fuel"' in q
    assert "toilets" not in q
    assert 'shop' not in q


def test_build_bbox_query_fuel_only():
    from app.workers.osm_import import build_bbox_query
    q = build_bbox_query("10.3,106.3,11.2,107.1", only="fuel")
    assert "amenity=fuel" in q
    assert "amenity=toilets" not in q
    assert "shop=" not in q


def test_build_bbox_query_all_includes_fuel_and_toilets():
    from app.workers.osm_import import build_bbox_query
    q = build_bbox_query("10.3,106.3,11.2,107.1")
    assert "amenity=fuel" in q
    assert "amenity=toilets" in q
    # convenience chỉ lấy chuỗi lớn, không lấy tạp hoá
    assert '["shop"="convenience"]["name"~"' in q
    assert "Circle" in q and "GS25" in q and "Family" in q and "WinMart" in q and "Ministop" in q
    assert "shop=supermarket" in q
    assert "shop=mall" in q
    # không có query convenience trần (không brand/name filter)
    assert "node[shop=convenience](10.3,106.3,11.2,107.1);" not in q


def test_build_area_query_all_includes_convenience_toilets_yes():
    from app.workers.osm_import import build_area_query
    q = build_area_query(3602091321)
    assert '["shop"="convenience"]["toilets"="yes"]["name"~"' in q
    assert 'node["shop"="convenience"](area.a);' not in q


def test_convenience_brand_filter():
    from app.workers.osm_import import is_allowed_convenience_element, map_tags
    ok = {"type": "node", "id": 1, "tags": {"shop": "convenience", "name": "Circle K Nguyen Trai"}}
    bad = {"type": "node", "id": 2, "tags": {"shop": "convenience", "name": "Tạp hóa cô Ba"}}
    non = {"type": "node", "id": 3, "tags": {"amenity": "toilets"}}
    assert is_allowed_convenience_element(ok) is True
    assert is_allowed_convenience_element(bad) is False
    assert is_allowed_convenience_element(non) is True
    assert map_tags(ok["tags"])["toilet_type"] == "CONVENIENCE_STORE"
    assert map_tags(bad["tags"])["toilet_type"] is None


def test_map_tags_fuel_is_gas_station():
    from app.workers.osm_import import map_tags
    mapped = map_tags({"amenity": "fuel", "name": "Petrolimex"})
    assert mapped["toilet_type"] == "GAS_STATION"
    assert mapped["name"] == "Petrolimex"


def test_build_upsert_record_gas_station():
    from app.workers.osm_import import build_upsert_record
    el = {"type": "node", "id": 555,
          "lat": 10.78, "lon": 106.70,
          "tags": {"amenity": "fuel", "brand": "Petrolimex", "opening_hours": "24/7"}}
    rec = build_upsert_record(el)
    assert rec["toilet_type"] == "GAS_STATION"
    assert rec["source_id"] == "node/555"
    assert rec["is_open_24h"] is True


def test_resolve_area_id_prefers_relation():
    from app.workers.osm_import import resolve_area_id
    results = [
        {"osm_type": "node", "osm_id": 1, "display_name": "x", "lat": "10", "lon": "106"},
        {"osm_type": "relation", "osm_id": 2091321, "display_name": "Ho Chi Minh City", "lat": "10.77", "lon": "106.70"},
    ]
    assert resolve_area_id(results) == 3600000000 + 2091321


def test_build_upsert_record_way_center():
    from app.workers.osm_import import build_upsert_record
    el = {"type": "way", "id": 123, "center": {"lat": 10.77, "lon": 106.70},
          "tags": {"amenity": "toilets", "fee": "no"}}
    rec = build_upsert_record(el)
    assert rec["latitude"] == 10.77
    assert rec["longitude"] == 106.70
    assert rec["source_id"] == "way/123"
    assert rec["is_free"] is True


def test_build_upsert_record_missing_coords():
    from app.workers.osm_import import build_upsert_record
    el = {"type": "relation", "id": 999, "tags": {"amenity": "toilets"}}
    rec = build_upsert_record(el)
    assert rec["latitude"] is None
    assert rec["longitude"] is None
