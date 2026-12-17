# RED: area coords — geocode_place + GET /wards/{code} lazy geocode
import pytest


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


@pytest.fixture
def db(sqlite_session_factory):
    from app.models import province as m
    Session = sqlite_session_factory([m.Province.__table__, m.Ward.__table__])
    s = Session()
    s.add(m.Province(code=79, name="Thành phố Hồ Chí Minh", codename="ho_chi_minh",
                     division_type="t", phone_code=28))
    s.add(m.Ward(code=26737, name="Phường Tân Định", codename="p",
                 division_type="phường", province_code=79))
    s.commit()
    yield s
    s.close()


def test_ward_detail_lazy_geocode_stores_coords(monkeypatch, client, db_override, db):
    from app.api.routes import provinces as pr
    monkeypatch.setattr(pr, "geocode_place", lambda q: (10.79, 106.67))
    # Cô lập khỏi Redis thật: tránh cache test này rò sang test khác.
    monkeypatch.setattr(pr, "cache_get", lambda k: None)
    monkeypatch.setattr(pr, "cache_set", lambda *a, **k: None)
    db_override(db)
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


def test_ward_detail_cached_skips_geocode(monkeypatch, client, db_override, db):
    from app.api.routes import provinces as pr
    from app.models.province import Ward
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
    db_override(db)
    r = client.get("/api/v1/wards/26737")
    assert r.status_code == 200
    assert r.json()["latitude"] == 10.8


def test_ward_detail_not_found(client, db_override, db):
    db_override(db)
    r = client.get("/api/v1/wards/999999")
    assert r.status_code == 404
