"""Favorites API: per-account saved places and offline sync support."""
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from app.models.favorite import Favorite
from app.models.gamification import ContributionEvent, ToiletVerification
from app.models.photo import ToiletPhoto
from app.models.report import Report
from app.models.review import Review
from app.models.toilet import Toilet
from app.models.user import User


@pytest.fixture(autouse=True)
def _rate_limit_off():
    from app.core.rate_limit import limiter

    prev = limiter.enabled
    limiter.enabled = False
    try:
        yield
    finally:
        limiter.enabled = prev


class FavoritesDB:
    """SQLite for favorites/users; toilets are simple stubs (no PostGIS)."""

    def __init__(self, session, toilets: dict):
        self.session = session
        self.toilets = toilets

    def get(self, model, ident):
        if model is Toilet:
            try:
                key = uuid.UUID(str(ident))
            except (ValueError, AttributeError):
                return None
            return self.toilets.get(key)
        return self.session.get(model, ident)

    def add(self, obj):
        if isinstance(obj, Toilet):
            self.toilets[obj.id] = obj
        else:
            self.session.add(obj)

    def delete(self, obj):
        if isinstance(obj, Toilet):
            self.toilets.pop(obj.id, None)
        else:
            self.session.delete(obj)

    def execute(self, *a, **k):
        return self.session.execute(*a, **k)

    def flush(self):
        self.session.flush()

    def commit(self):
        self.session.commit()

    def rollback(self):
        self.session.rollback()

    def close(self):
        self.session.close()

    def __getattr__(self, name):
        return getattr(self.session, name)


def _toilet(tid: uuid.UUID | None = None, **kw) -> SimpleNamespace:
    defaults = dict(
        id=tid or uuid.uuid4(),
        name="WC Bến Thành",
        toilet_type="PUBLIC",
        address="12 Lê Lợi, Quận 1",
        is_free=True,
        rating=4.5,
        review_count=12,
        verification_status="COMMUNITY_VERIFIED",
        last_verified_at=None,
        status="ACTIVE",
        is_open_24h=True,
        opening_hours=None,
        latitude=10.772,
        longitude=106.698,
    )
    defaults.update(kw)
    return SimpleNamespace(**defaults)


def _env(sqlite_session_factory, db_override, registered_user_override):
    TestingSession = sqlite_session_factory([User.__table__, Favorite.__table__])
    toilets: dict = {}
    uid = uuid.uuid4()

    def override_db():
        s = TestingSession()
        try:
            yield FavoritesDB(s, toilets)
        finally:
            s.close()

    db_override(override_db)
    user = registered_user_override(uid=uid)
    return SimpleNamespace(Session=TestingSession, toilets=toilets, uid=uid, user=user)


def _favorite_row(toilet: SimpleNamespace, uid: uuid.UUID, created_at=None) -> dict:
    return {
        "id": toilet.id,
        "name": toilet.name,
        "toilet_type": toilet.toilet_type,
        "address": toilet.address,
        "latitude": toilet.latitude,
        "longitude": toilet.longitude,
        "distance_meters": 0,
        "is_free": toilet.is_free,
        "rating": toilet.rating,
        "review_count": toilet.review_count,
        "verification_status": toilet.verification_status,
        "is_open_24h": toilet.is_open_24h,
        "opening_hours": toilet.opening_hours,
        "last_verified_at": toilet.last_verified_at,
        "created_at": created_at or datetime.now(timezone.utc),
    }


def test_favorites_require_login(client):
    assert client.get("/api/v1/users/me/favorites").status_code == 401


def test_favorites_reject_anonymous_device_token(
    client, sqlite_session_factory, db_override, auth_override
):
    TestingSession = sqlite_session_factory([User.__table__, Favorite.__table__])

    def override_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()

    db_override(override_db)
    auth_override(str(uuid.uuid4()))
    r = client.get("/api/v1/users/me/favorites")
    assert r.status_code == 403, r.text
    assert r.json()["detail"] == "login required"


def test_put_get_delete_favorite_roundtrip_is_idempotent(
    client, sqlite_session_factory, db_override, registered_user_override, monkeypatch
):
    from app.api.routes import favorites as favorites_routes
    from app.repositories import toilet_repository

    env = _env(sqlite_session_factory, db_override, registered_user_override)
    t = _toilet()
    env.toilets[t.id] = t
    seen = {}

    def fake_favorited_items(db, user_id, lat=None, lng=None):
        seen.update(user_id=user_id, lat=lat, lng=lng)
        return [toilet_repository._row_to_item(_favorite_row(t, env.uid))]

    monkeypatch.setattr(favorites_routes, "favorited_items", fake_favorited_items)

    r1 = client.put(f"/api/v1/users/me/favorites/{t.id}")
    assert r1.status_code == 200, r1.text
    assert r1.json()["favorited"] is True
    assert r1.headers.get("cache-control") == "no-store"
    # Gọi lại lần nữa vẫn 200 và không tạo dòng trùng.
    r2 = client.put(f"/api/v1/users/me/favorites/{t.id}")
    assert r2.status_code == 200, r2.text
    s = env.Session()
    try:
        assert s.execute(select(func.count()).select_from(Favorite)).scalar_one() == 1
    finally:
        s.close()

    g = client.get("/api/v1/users/me/favorites?lat=10.77&lng=106.7")
    assert g.status_code == 200, g.text
    assert g.headers.get("cache-control") == "no-store"
    assert seen["user_id"] == str(env.uid)
    assert seen["lat"] == 10.77 and seen["lng"] == 106.7
    body = g.json()
    assert body["total"] == 1
    assert body["items"][0]["id"] == str(t.id)
    assert body["items"][0]["name"] == "WC Bến Thành"
    assert body["items"][0]["open_now"] is True

    d1 = client.delete(f"/api/v1/users/me/favorites/{t.id}")
    assert d1.status_code == 200, d1.text
    assert d1.json()["favorited"] is False
    d2 = client.delete(f"/api/v1/users/me/favorites/{t.id}")
    assert d2.status_code == 200, d2.text
    s = env.Session()
    try:
        assert s.execute(select(func.count()).select_from(Favorite)).scalar_one() == 0
    finally:
        s.close()


def test_favorite_rejects_unknown_inactive_or_invalid_toilet(
    client, sqlite_session_factory, db_override, registered_user_override
):
    env = _env(sqlite_session_factory, db_override, registered_user_override)
    hidden = _toilet(status="HIDDEN")
    env.toilets[hidden.id] = hidden

    assert client.put("/api/v1/users/me/favorites/not-a-uuid").status_code == 404
    unknown = uuid.uuid4()
    assert client.put(f"/api/v1/users/me/favorites/{unknown}").status_code == 404
    assert client.put(f"/api/v1/users/me/favorites/{hidden.id}").status_code == 404
    # Xoá id không tồn tại vẫn idempotent; id sai định dạng -> 404.
    assert client.delete(f"/api/v1/users/me/favorites/{unknown}").status_code == 200
    assert client.delete("/api/v1/users/me/favorites/not-a-uuid").status_code == 404


def test_favorites_are_scoped_per_user(
    client, sqlite_session_factory, db_override, registered_user_override, monkeypatch
):
    from app.api.routes import favorites as favorites_routes

    env = _env(sqlite_session_factory, db_override, registered_user_override)
    t = _toilet()
    env.toilets[t.id] = t
    monkeypatch.setattr(favorites_routes, "favorited_items", lambda db, uid, lat=None, lng=None: [])
    assert client.put(f"/api/v1/users/me/favorites/{t.id}").status_code == 200

    other_uid = uuid.uuid4()
    registered_user_override(uid=other_uid, email="other@example.com")
    assert client.get("/api/v1/users/me/favorites").json()["total"] == 0
    s = env.Session()
    try:
        rows = s.execute(select(Favorite.user_id, Favorite.toilet_id)).all()
        assert rows == [(str(env.uid), t.id)]
    finally:
        s.close()


def test_delete_account_removes_favorites(
    client, sqlite_session_factory, db_override, auth_override, monkeypatch
):
    from app.api.routes import users as users_routes
    from app.models.user_session import UserSession

    monkeypatch.setattr(users_routes, "revoke_user_tokens", lambda uid: None)
    monkeypatch.setattr(users_routes, "delete_photo_objects", lambda urls: None)
    TestingSession = sqlite_session_factory([
        User.__table__, Review.__table__, ToiletPhoto.__table__,
        Report.__table__, ContributionEvent.__table__,
        ToiletVerification.__table__, Favorite.__table__,
        UserSession.__table__,
    ])
    uid = uuid.uuid4()
    s = TestingSession()
    try:
        s.add(User(id=uid, email="fav-del@example.com", name="Fav Del"))
        s.add(Favorite(user_id=str(uid), toilet_id=uuid.uuid4()))
        s.commit()
    finally:
        s.close()

    def override_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()

    db_override(override_db)
    auth_override(str(uid))
    r = client.delete("/api/v1/users/me")
    assert r.status_code == 200, r.text
    s = TestingSession()
    try:
        assert s.execute(select(func.count()).select_from(Favorite)).scalar_one() == 0
    finally:
        s.close()


def test_repository_maps_favorite_rows_to_nearby_shape():
    from app.repositories.toilet_repository import favorited_items

    tid = uuid.uuid4()
    verified = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)

    class Result:
        def mappings(self):
            return self

        def all(self):
            return [{
                "id": tid, "name": "WC (10.7700, 106.7000)", "toilet_type": "MALL",
                "address": "Quận 1", "latitude": 10.77, "longitude": 106.7,
                "distance_meters": 250.0, "is_free": False, "rating": 4,
                "review_count": 3, "verification_status": "COMMUNITY_VERIFIED",
                "is_open_24h": False, "opening_hours": "07:00-22:00",
                "last_verified_at": verified,
            }]

    class DB:
        def __init__(self):
            self.params = None

        def execute(self, sql, params):
            self.params = params
            assert "favorites" in str(sql).lower()
            return Result()

    db = DB()
    items = favorited_items(db, "user-1", 10.77, 106.7)
    assert db.params["uid"] == "user-1"
    assert db.params["lat"] == 10.77 and db.params["lng"] == 106.7
    item = items[0]
    assert item["id"] == tid
    assert item["name"] == "WC"
    assert item["walking_minutes"] == 3.1
    assert item["open_now"] in (True, False)
    assert item["last_verified_at"] == verified.isoformat()
