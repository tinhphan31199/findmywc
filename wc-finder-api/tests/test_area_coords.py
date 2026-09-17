# RED: area coords — geocode_place + GET /wards/{code} lazy geocode
from fastapi.testclient import TestClient


def _resp(payload):
    class Resp:
        def raise_for_status(self):
            pass

        def json(self):
            return payload

    return Resp()


def test_geocode_place_parses_first_result(monkeypatch):
    from app.workers import province_sync as ps
    monkeypatch.setattr(ps.httpx, "get", lambda *a, **k: _resp(
        [{"lat": "10.7769", "lon": "106.7009", "display_name": "HCM"}]))
    monkeypatch.setattr(ps.time, "sleep", lambda s: None)
    assert ps.geocode_place("Ho Chi Minh City") == (10.7769, 106.7009)


def test_geocode_place_empty_returns_none(monkeypatch):
    from app.workers import province_sync as ps
    monkeypatch.setattr(ps.httpx, "get", lambda *a, **k: _resp([]))
    monkeypatch.setattr(ps.time, "sleep", lambda s: None)
    assert ps.geocode_place("No Such Place xyz") == (None, None)


def _sqlite_session():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    from app.core.database import Base
    from app.models import province as m
    # StaticPool: share one :memory: connection across TestClient threads.
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                           poolclass=StaticPool)
    Base.metadata.create_all(engine, tables=[m.Province.__table__, m.Ward.__table__])
    s = sessionmaker(bind=engine)()
    s.add(m.Province(code=79, name="Thành phố Hồ Chí Minh", codename="ho_chi_minh",
                     division_type="t", phone_code=28))
    s.add(m.Ward(code=26737, name="Phường Tân Định", codename="p",
                 division_type="phường", province_code=79))
    s.commit()
    return s


def _client_with_db(db):
    from app.main import app
    from app.core.database import get_db
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def test_ward_detail_lazy_geocode_stores_coords(monkeypatch):
    from app.api.routes import provinces as pr
    db = _sqlite_session()
    monkeypatch.setattr(pr, "geocode_place", lambda q: (10.79, 106.67))
    # Cô lập khỏi Redis thật: tránh cache test này rò sang test khác.
    monkeypatch.setattr(pr, "cache_get", lambda k: None)
    monkeypatch.setattr(pr, "cache_set", lambda *a, **k: None)
    client = _client_with_db(db)
    try:
        r = client.get("/api/v1/wards/26737")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["latitude"] == 10.79
        assert body["longitude"] == 106.67
        assert body["province"]["code"] == 79
        db.expire_all()
        from app.models.province import Ward
        w = db.get(Ward, 26737)
        assert float(w.latitude) == 10.79
    finally:
        from app.main import app
        app.dependency_overrides.clear()
        db.close()


def test_ward_detail_cached_skips_geocode(monkeypatch):
    from app.api.routes import provinces as pr
    from app.models.province import Ward
    db = _sqlite_session()
    w = db.get(Ward, 26737)
    w.latitude = 10.8
    w.longitude = 106.6
    db.commit()

    def _boom(q):
        raise AssertionError("geocode must not be called for cached ward")

    monkeypatch.setattr(pr, "geocode_place", _boom)
    # Cô lập khỏi Redis thật.
    monkeypatch.setattr(pr, "cache_get", lambda k: None)
    monkeypatch.setattr(pr, "cache_set", lambda *a, **k: None)
    client = _client_with_db(db)
    try:
        r = client.get("/api/v1/wards/26737")
        assert r.status_code == 200
        assert r.json()["latitude"] == 10.8
    finally:
        from app.main import app
        app.dependency_overrides.clear()
        db.close()


def test_ward_detail_not_found():
    from app.main import app
    from app.core.database import get_db
    db = _sqlite_session()
    app.dependency_overrides[get_db] = lambda: db
    try:
        r = TestClient(app).get("/api/v1/wards/999999")
        assert r.status_code == 404
    finally:
        app.dependency_overrides.clear()
        db.close()
