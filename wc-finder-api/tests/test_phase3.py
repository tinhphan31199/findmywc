# Phase 3 tests: smart ranking, opening-hours open_now, OSM bbox/gender, bucket fail-soft.
from datetime import datetime, timezone


def test_is_open_now_24_7():
    from app.services.search_service import is_open_now
    assert is_open_now(True, None) is True
    assert is_open_now(None, "24/7") is True
    assert is_open_now(False, "24/7") is True


def test_is_open_now_range():
    from app.services.search_service import is_open_now
    noon = datetime(2026, 9, 15, 12, 0, tzinfo=timezone.utc)
    night = datetime(2026, 9, 15, 23, 30, tzinfo=timezone.utc)
    assert is_open_now(None, "06:00-22:00", noon) is True
    assert is_open_now(None, "06:00-22:00", night) is False


def test_is_open_now_overnight_and_unknown():
    from app.services.search_service import is_open_now
    late = datetime(2026, 9, 15, 23, 0, tzinfo=timezone.utc)
    early = datetime(2026, 9, 15, 5, 0, tzinfo=timezone.utc)
    assert is_open_now(None, "20:00-02:00", late) is True
    assert is_open_now(None, "20:00-02:00", early) is False
    assert is_open_now(None, None) is None
    assert is_open_now(None, "garbage") is None


def test_smart_ranking_reported_closed_after_open():
    # Spec example: 150m reported/closed ranks AFTER 250m open.
    from app.services.search_service import rank_items
    items = [
        {"id": "a", "distance_meters": 150.0, "open_now": False, "rating": 4.5,
         "verification_status": "REPORTED", "last_verified_at": None, "review_count": 0},
        {"id": "b", "distance_meters": 250.0, "open_now": True, "rating": 4.0,
         "verification_status": "COMMUNITY_VERIFIED", "last_verified_at": None, "review_count": 5},
    ]
    ranked = rank_items(items, radius_m=2000, sort="smart")
    assert [i["id"] for i in ranked] == ["b", "a"]


def test_ranking_distance_sort_keeps_order():
    from app.services.search_service import rank_items
    items = [
        {"id": "a", "distance_meters": 150.0, "open_now": False, "rating": 1.0,
         "verification_status": "REPORTED"},
        {"id": "b", "distance_meters": 250.0, "open_now": True, "rating": 5.0,
         "verification_status": "ADMIN_VERIFIED"},
    ]
    ranked = rank_items(items, radius_m=2000, sort="distance")
    assert [i["id"] for i in ranked] == ["a", "b"]


def test_ranking_tolerates_minimal_items():
    from app.services.search_service import rank_items
    items = [{"id": "x", "distance_meters": 5.0}]
    ranked = rank_items(items, radius_m=2000, sort="smart")
    assert len(ranked) == 1 and ranked[0]["id"] == "x"


def test_osm_bbox_default_order():
    # Overpass QL bbox order: south,west,north,east = lat_min,lon_min,lat_max,lon_max.
    import app.workers.osm_import as oi
    parts = [float(p) for p in oi.DEFAULT_BBOX.split(",")]
    south, west, north, east = parts
    assert -90 <= south <= 90 and -90 <= north <= 90
    assert south < north and west < east
    assert 9 <= south <= 12 and 105 <= west <= 108  # HCMC area


def test_osm_gender_mapping_explicit():
    from app.workers.osm_import import map_tags
    assert map_tags({"male": "yes", "female": "yes"})["gender"] == "unisex"
    assert map_tags({"female": "yes"})["gender"] == "female"
    assert map_tags({"male": "yes"})["gender"] == "male"
    assert map_tags({})["gender"] is None


def test_ensure_bucket_skips_without_storage(monkeypatch):
    from app.core import config
    import app.api.routes.uploads as uploads
    st = config.Settings()
    st.S3_ENDPOINT = None
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    assert uploads.ensure_bucket() is False
