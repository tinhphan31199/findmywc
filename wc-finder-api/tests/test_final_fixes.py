"""Final-review must-fix batch tests (no network, no slow sleeps)."""
import uuid
from fastapi.testclient import TestClient
from app.main import app
from app.core.database import get_db
from app.core.security import get_current_user
from app.api.routes import toilets as toilets_routes

client = TestClient(app, raise_server_exceptions=False)


def _auth_override():
    app.dependency_overrides[get_current_user] = lambda: "test-user"
    return app.dependency_overrides


def _clear():
    app.dependency_overrides.clear()


class FakeDB:
    def __init__(self, toilet=None, lat=10.77, lng=106.70):
        self.toilet = toilet
        self.added = []
        self.lat = lat
        self.lng = lng

    def get(self, model, tid):
        return self.toilet

    def execute(self, *a, **k):
        class R:
            def mappings(self_inner):
                class M:
                    def first(self2):
                        return {"latitude": 10.77, "longitude": 106.70}
                    def all(self2):
                        return []
                return M()
        return R()

    def add(self, obj):
        obj.id = uuid.uuid4()
        obj.verification_status = "UNVERIFIED"
        self.added.append(obj)

    def commit(self):
        pass

    def refresh(self, obj):
        pass


def test_create_missing_coords_422():
    _auth_override()
    app.dependency_overrides[get_db] = lambda: FakeDB()
    try:
        r = client.post("/api/v1/toilets", json={"name": "x"})
        assert r.status_code == 422, r.text
    finally:
        _clear()


def test_create_trailing_slash_201(monkeypatch):
    _auth_override()
    monkeypatch.setattr(toilets_routes, "search_nearby", lambda *a, **k: [])
    monkeypatch.setattr(toilets_routes, "invalidate_nearby_cache", lambda: 1)
    app.dependency_overrides[get_db] = lambda: FakeDB()
    try:
        r = client.post("/api/v1/toilets/", json={"latitude": 10.77, "longitude": 106.70})
        assert r.status_code == 201, r.text
        assert r.json()["verification_status"] == "UNVERIFIED"
    finally:
        _clear()


def test_create_invalidates_cache(monkeypatch):
    _auth_override()
    monkeypatch.setattr(toilets_routes, "search_nearby", lambda *a, **k: [])
    called = {}
    monkeypatch.setattr(toilets_routes, "invalidate_nearby_cache", lambda: called.setdefault("hit", True) or 1)
    app.dependency_overrides[get_db] = lambda: FakeDB()
    try:
        r = client.post("/api/v1/toilets", json={"latitude": 10.77, "longitude": 106.70})
        assert r.status_code == 201, r.text
        assert called.get("hit") is True
    finally:
        _clear()


def test_detail_malformed_404():
    app.dependency_overrides[get_db] = lambda: FakeDB(toilet=None)
    try:
        r = client.get("/api/v1/toilets/not-a-uuid")
        assert r.status_code == 404, r.text
    finally:
        _clear()


def test_detail_fuller_shape():
    from app.models.toilet import Toilet
    t = Toilet(name="WC", address="addr", verification_status="UNVERIFIED")
    t.id = uuid.uuid4()
    t.is_free = True
    t.is_open_24h = True
    t.opening_hours = "24/7"
    t.wheelchair = True
    t.baby_changing = False
    t.bidet = True
    t.shower = False
    t.review_count = 3
    app.dependency_overrides[get_db] = lambda: FakeDB(toilet=t)
    try:
        r = client.get(f"/api/v1/toilets/{t.id}")
        assert r.status_code == 200, r.text
        b = r.json()
        assert b["location"] == {"latitude": 10.77, "longitude": 106.70}
        assert b["features"] == {"wheelchair": True, "baby_changing": False, "bidet": True, "shower": False}
        assert b["verification"]["status"] == "UNVERIFIED"
        assert b["photos"] == []
        assert b["open_now"] is True and "is_open_24h" not in b
    finally:
        _clear()


def test_nearby_excludes_raw_flag(monkeypatch):
    app.dependency_overrides[get_db] = lambda: None
    real = [{
        "id": str(uuid.uuid4()), "name": "x", "latitude": 10.0, "longitude": 20.0,
        "distance_meters": 5.0, "walking_minutes": 0.1, "is_free": True,
        "open_now": True, "rating": None, "verification_status": "UNVERIFIED",
    }]
    monkeypatch.setattr(toilets_routes, "search_nearby", lambda *a, **k: real)
    monkeypatch.setattr(toilets_routes, "search_nearby_with_total",
                        lambda *a, **k: (real, len(real)))
    monkeypatch.setattr(toilets_routes, "count_nearby", lambda *a, **k: len(real))
    monkeypatch.setattr(toilets_routes, "cache_get", lambda k: None)
    monkeypatch.setattr(toilets_routes, "cache_set", lambda *a, **k: None)
    try:
        r = client.get("/api/v1/toilets/nearby?lat=10&lng=20")
        assert r.status_code == 200, r.text
        assert "is_open_24h" not in r.json()["items"][0]
        assert "open_now" in r.json()["items"][0]
    finally:
        _clear()


def test_duplicates_radius_param(monkeypatch):
    app.dependency_overrides[get_db] = lambda: None
    seen = {}
    def fake(db, lat, lng, radius, limit, *a, **k):
        seen["radius"] = radius
        return []
    monkeypatch.setattr(toilets_routes, "search_nearby", fake)
    try:
        r = client.get("/api/v1/toilets/duplicates?lat=10&lng=20&radius=50")
        assert r.status_code == 200 and seen["radius"] == 50
        r2 = client.get("/api/v1/toilets/duplicates?lat=10&lng=20&radius=500")
        assert r2.status_code == 422
    finally:
        _clear()


def test_rate_limit_config_exists():
    assert getattr(app.state, "limiter", None) is not None
    # POST /toilets limited to 10/min and auth endpoints carry limits
    from app.core.rate_limit import limiter
    from slowapi.errors import RateLimitExceeded
    assert limiter is not None
    assert RateLimitExceeded in app.exception_handlers  # -> 429 when exceeded


def test_auth_token_alias_and_json_body():
    r = client.post("/api/v1/auth/anonymous", json={"device_id": "d1"})
    assert r.status_code == 200 and "access_token" in r.json(), r.text
    r2 = client.post("/api/v1/auth/token", json={"device_id": "d1"})
    assert r2.status_code == 200 and "access_token" in r2.json(), r2.text
    r3 = client.post("/api/v1/auth/anonymous?device_id=d1")
    assert r3.status_code == 200, r3.text


def test_nearby_new_filters_accepted(monkeypatch):
    app.dependency_overrides[get_db] = lambda: None
    seen = {}
    def fake(db, lat, lng, radius, limit, free_only=None, wheelchair=None, gender=None, open_now=None):
        seen.update(gender=gender, open_now=open_now)
        return []
    monkeypatch.setattr(toilets_routes, "search_nearby", fake)
    monkeypatch.setattr(toilets_routes, "count_nearby", lambda *a, **k: 0)
    monkeypatch.setattr(toilets_routes, "cache_get", lambda k: None)
    monkeypatch.setattr(toilets_routes, "cache_set", lambda *a, **k: None)
    try:
        r = client.get("/api/v1/toilets/nearby?lat=10&lng=20&gender=female&open_now=true&sort=rating")
        assert r.status_code == 200, r.text
        assert seen == {"gender": "female", "open_now": True}
    finally:
        _clear()


def test_model_has_new_columns():
    from app.models.toilet import Toilet
    cols = set(Toilet.__table__.columns.keys())
    assert {"cleanliness_score", "created_at", "updated_at", "last_verified_at"} <= cols


def test_osm_build_upsert_record():
    from app.workers.osm_import import build_upsert_record, map_tags
    el = {"type": "node", "id": 123, "lat": 10.77, "lon": 106.70,
          "tags": {"amenity": "toilets", "name": "WC", "fee": "no", "wheelchair": "yes"}}
    rec = build_upsert_record(el)
    assert rec["source"] == "OSM" and rec["source_id"] == "node/123"
    assert rec["is_free"] is True and rec["latitude"] == 10.77
    assert map_tags({"fee": "no"})["is_free"] is True


def _describe_toilet(content=None):
    from app.models.toilet import Toilet
    t = Toilet(name="WC", address="addr", verification_status="UNVERIFIED")
    t.id = uuid.uuid4()
    t.content = content
    return t


def test_describe_cached_no_gemini_call(monkeypatch):
    from app.services import gemini_service
    _auth_override()
    t = _describe_toilet(content="Mô tả sẵn")
    app.dependency_overrides[get_db] = lambda: FakeDB(toilet=t)
    def boom(*a, **k):
        raise AssertionError("không được gọi Gemini khi đã có content")
    monkeypatch.setattr(gemini_service, "describe_toilet", boom)
    try:
        r = client.post(f"/api/v1/toilets/{t.id}/describe")
        assert r.status_code == 200, r.text
        assert r.json() == {"id": str(t.id), "content": "Mô tả sẵn", "cached": True}
    finally:
        _clear()


def test_describe_generates_and_saves(monkeypatch):
    from app.services import gemini_service
    _auth_override()
    t = _describe_toilet()
    app.dependency_overrides[get_db] = lambda: FakeDB(toilet=t)
    monkeypatch.setattr(gemini_service, "describe_toilet", lambda *a, **k: "WC sạch trong TTTM.")
    try:
        r = client.post(f"/api/v1/toilets/{t.id}/describe")
        assert r.status_code == 200, r.text
        assert r.json()["content"] == "WC sạch trong TTTM."
        assert r.json()["cached"] is False
        assert t.content == "WC sạch trong TTTM."
    finally:
        _clear()


def test_describe_no_info_404(monkeypatch):
    from app.services import gemini_service
    _auth_override()
    t = _describe_toilet()
    app.dependency_overrides[get_db] = lambda: FakeDB(toilet=t)
    monkeypatch.setattr(gemini_service, "describe_toilet", lambda *a, **k: None)
    try:
        r = client.post(f"/api/v1/toilets/{t.id}/describe")
        assert r.status_code == 404, r.text
    finally:
        _clear()


def test_describe_toilet_none_on_marker(monkeypatch):
    from app.services import gemini_service
    monkeypatch.setattr(gemini_service, "_generate_text", lambda *a, **k: ("KHONG_TIM_THAY", "m"))
    assert gemini_service.describe_toilet("WC", "addr", 10.7, 106.7) is None
    monkeypatch.setattr(gemini_service, "_generate_text", lambda *a, **k: ("  WC sạch, miễn phí.  ", "m"))
    assert gemini_service.describe_toilet("WC", "addr", 10.7, 106.7) == "WC sạch, miễn phí."
