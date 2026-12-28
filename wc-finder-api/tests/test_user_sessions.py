import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.main import app
from app.models.password_reset import PasswordReset
from app.models.user import User
from app.models.user_session import UserSession

client = TestClient(app)


@pytest.fixture(autouse=True)
def _disable_rate_limit():
    from app.core.rate_limit import limiter

    prev = limiter.enabled
    limiter.enabled = False
    try:
        yield
    finally:
        limiter.enabled = prev


@pytest.fixture(autouse=True)
def _auth_stubs(monkeypatch):
    import app.api.routes.auth as auth_routes
    from app.core import security as security_mod

    store: dict[str, str] = {}
    monkeypatch.setattr(auth_routes, "raw_get", lambda key: store.get(key))
    monkeypatch.setattr(
        auth_routes,
        "raw_incr",
        lambda key, ttl: store.__setitem__(key, str(int(store.get(key, 0)) + 1))
        or int(store[key]),
    )
    monkeypatch.setattr(auth_routes, "raw_delete", lambda key: store.pop(key, None))
    monkeypatch.setattr(auth_routes, "revoke_user_tokens", lambda uid: None)
    monkeypatch.setattr(security_mod, "token_revoked_at", lambda uid: None)


def _db_dep(TestingSession):
    def override_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()

    return override_db


def _setup(sqlite_session_factory, db_override, tables=None):
    from app.core.passwords import hash_password

    tables = tables or [User.__table__, UserSession.__table__]
    TestingSession = sqlite_session_factory(tables)
    db = TestingSession()
    user = User(
        email="mobile@example.com",
        name="Mobile User",
        password_hash=hash_password("secret-123"),
    )
    db.add(user)
    db.commit()
    uid = str(user.id)
    db.close()
    db_override(_db_dep(TestingSession))
    return TestingSession, uid


def _login(**extra):
    payload = {"email": "mobile@example.com", "password": "secret-123"}
    payload.update(extra)
    return client.post(
        "/api/v1/auth/login",
        json=payload,
        headers={"User-Agent": "WC-Finder-Test/1.0"},
    )


def _aware(dt):
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def test_login_creates_session_with_device_metadata(sqlite_session_factory, db_override):
    TestingSession, uid = _setup(sqlite_session_factory, db_override)
    r = _login(
        device_id="device-12345678",
        device_name="Pixel 8",
        platform="android",
        app_version="1.2.3",
    )
    assert r.status_code == 200, r.text
    data = r.json()
    from app.core.security import decode_token_claims

    access = decode_token_claims(data["access_token"], expect_typ="access")
    refresh = decode_token_claims(data["refresh_token"], expect_typ="refresh")
    assert access["sub"] == uid
    assert access["sid"] == refresh["sid"]

    db = TestingSession()
    try:
        session = db.execute(select(UserSession)).scalar_one()
        assert str(session.id) == access["sid"]
        assert str(session.user_id) == uid
        assert session.device_id == "device-12345678"
        assert session.device_name == "Pixel 8"
        assert session.platform == "android"
        assert session.app_version == "1.2.3"
        assert session.user_agent == "WC-Finder-Test/1.0"
        assert session.ip
        assert session.revoked_at is None
        assert _aware(session.expires_at) > datetime.now(timezone.utc)
    finally:
        db.close()


def test_heartbeat_updates_last_seen_and_returns_401_when_kicked(
    sqlite_session_factory, db_override
):
    TestingSession, _ = _setup(sqlite_session_factory, db_override)
    login = _login()
    assert login.status_code == 200, login.text
    data = login.json()
    token = data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    old = datetime.now(timezone.utc) - timedelta(hours=1)
    db = TestingSession()
    try:
        session = db.execute(select(UserSession)).scalar_one()
        session.last_seen_at = old
        db.commit()
        sid = session.id
    finally:
        db.close()

    r = client.post("/api/v1/auth/session/heartbeat", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True}
    db = TestingSession()
    try:
        updated = db.get(UserSession, sid)
        assert _aware(updated.last_seen_at) > old
    finally:
        db.close()

    db = TestingSession()
    try:
        row = db.get(UserSession, sid)
        row.revoked_at = datetime.now(timezone.utc)
        row.revoked_reason = "admin_kick"
        row.revoked_by = "admin@wc.app"
        db.commit()
    finally:
        db.close()

    r2 = client.post("/api/v1/auth/session/heartbeat", headers=headers)
    assert r2.status_code == 401
    assert r2.json()["detail"] == "session revoked"
    r3 = client.get("/api/v1/users/me", headers=headers)
    assert r3.status_code == 401
    r4 = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": data["refresh_token"]}
    )
    assert r4.status_code == 401


def test_refresh_rotates_tokens_and_extends_active_session(
    sqlite_session_factory, db_override
):
    TestingSession, uid = _setup(sqlite_session_factory, db_override)
    login = _login(device_id="device-12345678")
    data = login.json()
    old = datetime.now(timezone.utc) - timedelta(days=2)
    near_expiry = datetime.now(timezone.utc) + timedelta(days=1)
    db = TestingSession()
    try:
        session = db.execute(select(UserSession)).scalar_one()
        session.last_seen_at = old
        session.expires_at = near_expiry
        db.commit()
        sid = str(session.id)
    finally:
        db.close()

    r = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": data["refresh_token"]}
    )
    assert r.status_code == 200, r.text
    new_data = r.json()
    assert new_data["access_token"]
    assert new_data["refresh_token"]
    assert new_data["refresh_token"] != data["refresh_token"]

    from app.core.security import decode_token_claims

    access = decode_token_claims(new_data["access_token"], expect_typ="access")
    refresh = decode_token_claims(new_data["refresh_token"], expect_typ="refresh")
    assert access["sub"] == uid
    assert access["sid"] == sid
    assert refresh["sid"] == sid

    db = TestingSession()
    try:
        session = db.get(UserSession, uuid.UUID(sid))
        assert _aware(session.last_seen_at) > old
        assert _aware(session.expires_at) > near_expiry
        assert session.revoked_at is None
    finally:
        db.close()

    heartbeat = client.post(
        "/api/v1/auth/session/heartbeat",
        headers={"Authorization": f"Bearer {new_data['access_token']}"},
    )
    assert heartbeat.status_code == 200


def test_expired_session_rejected(sqlite_session_factory, db_override):
    TestingSession, _ = _setup(sqlite_session_factory, db_override)
    data = _login().json()
    db = TestingSession()
    try:
        session = db.execute(select(UserSession)).scalar_one()
        session.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    finally:
        db.close()
    r = client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert r.status_code == 401
    assert r.json()["detail"] == "session expired"
    r2 = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": data["refresh_token"]}
    )
    assert r2.status_code == 401


def test_logout_revokes_only_current_session(sqlite_session_factory, db_override):
    TestingSession, _ = _setup(sqlite_session_factory, db_override)
    first = _login(device_id="device-first-123").json()
    second = _login(device_id="device-second-12").json()
    r = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {first['access_token']}"},
    )
    assert r.status_code == 200, r.text
    db = TestingSession()
    try:
        rows = db.execute(select(UserSession)).scalars().all()
        assert len(rows) == 2
        revoked = [row for row in rows if row.revoked_at is not None]
        assert len(revoked) == 1
        assert revoked[0].revoked_reason == "logout"
    finally:
        db.close()
    assert (
        client.get(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {first['access_token']}"},
        ).status_code
        == 401
    )
    assert (
        client.get(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {second['access_token']}"},
        ).status_code
        == 200
    )


def test_password_reset_revokes_active_sessions(
    sqlite_session_factory, db_override, monkeypatch
):
    import app.api.routes.auth as auth_routes
    from app.core.passwords import hash_password

    TestingSession, uid = _setup(
        sqlite_session_factory,
        db_override,
        [User.__table__, UserSession.__table__, PasswordReset.__table__],
    )
    data = _login().json()
    now = datetime.now(timezone.utc)
    db = TestingSession()
    try:
        db.add(
            PasswordReset(
                user_id=uuid.UUID(uid),
                code_hash=hash_password("123456"),
                expires_at=now + timedelta(minutes=10),
                attempts=0,
                created_at=now,
            )
        )
        db.commit()
    finally:
        db.close()
    monkeypatch.setattr(auth_routes, "revoke_user_tokens", lambda uid: None)

    r = client.post(
        "/api/v1/auth/reset",
        json={
            "email": "mobile@example.com",
            "code": "123456",
            "new_password": "newpass-123",
        },
    )
    assert r.status_code == 200, r.text
    db = TestingSession()
    try:
        session = db.execute(select(UserSession)).scalar_one()
        assert session.revoked_at is not None
        assert session.revoked_reason == "password_reset"
    finally:
        db.close()
    assert (
        client.get(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {data['access_token']}"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/refresh", json={"refresh_token": data["refresh_token"]}
        ).status_code
        == 401
    )


def test_anonymous_token_still_works_without_session(
    sqlite_session_factory, db_override
):
    from app.core.security import create_access_token

    _setup(sqlite_session_factory, db_override)
    uid = str(uuid.uuid5(uuid.NAMESPACE_DNS, "device-anon-12345"))
    token = create_access_token(uid)
    r = client.post(
        "/api/v1/auth/session/heartbeat",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r.status_code == 200
    r2 = client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r2.status_code == 200
    assert r2.json()["email"] is None


def test_heartbeat_tracks_in_app_presence(sqlite_session_factory, db_override):
    TestingSession, _ = _setup(sqlite_session_factory, db_override)
    data = _login(device_id="device-presence-1").json()
    headers = {"Authorization": f"Bearer {data['access_token']}"}

    db = TestingSession()
    try:
        session = db.execute(select(UserSession)).scalar_one()
        assert session.in_app is True
        sid = session.id
    finally:
        db.close()

    out = client.post(
        "/api/v1/auth/session/heartbeat",
        json={"in_app": False},
        headers=headers,
    )
    assert out.status_code == 200, out.text
    db = TestingSession()
    try:
        assert db.get(UserSession, sid).in_app is False
    finally:
        db.close()

    back = client.post(
        "/api/v1/auth/session/heartbeat",
        json={"in_app": True},
        headers=headers,
    )
    assert back.status_code == 200, back.text
    db = TestingSession()
    try:
        assert db.get(UserSession, sid).in_app is True
    finally:
        db.close()


def test_ensure_creates_session_for_legacy_logged_in_user(
    sqlite_session_factory, db_override
):
    from app.core.security import create_access_token, decode_token_claims

    TestingSession, uid = _setup(sqlite_session_factory, db_override)
    legacy_token = create_access_token(uid)
    r = client.post(
        "/api/v1/auth/session/ensure",
        json={
            "device_id": "device-legacy-123",
            "device_name": "iPhone 15",
            "platform": "ios",
            "app_version": "2.0.0",
        },
        headers={"Authorization": f"Bearer {legacy_token}"},
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["created"] is True
    assert data["access_token"] and data["refresh_token"]
    access = decode_token_claims(data["access_token"], expect_typ="access")
    refresh = decode_token_claims(data["refresh_token"], expect_typ="refresh")
    assert access["sub"] == uid
    assert access["sid"] == refresh["sid"]
    sid = access["sid"]

    db = TestingSession()
    try:
        session = db.execute(select(UserSession)).scalar_one()
        assert str(session.id) == sid
        assert str(session.user_id) == uid
        assert session.device_id == "device-legacy-123"
        assert session.device_name == "iPhone 15"
        assert session.platform == "ios"
        assert session.app_version == "2.0.0"
        assert session.in_app is True
    finally:
        db.close()

    new_headers = {"Authorization": f"Bearer {data['access_token']}"}
    assert client.get("/api/v1/users/me", headers=new_headers).status_code == 200
    assert (
        client.post(
            "/api/v1/auth/session/heartbeat",
            json={"in_app": False},
            headers=new_headers,
        ).status_code
        == 200
    )
    again = client.post(
        "/api/v1/auth/session/ensure",
        json={"device_id": "device-legacy-123"},
        headers=new_headers,
    )
    assert again.status_code == 200, again.text
    again_data = again.json()
    assert again_data["created"] is False
    assert "access_token" not in again_data
    db = TestingSession()
    try:
        rows = db.execute(select(UserSession)).scalars().all()
        assert len(rows) == 1
        assert rows[0].in_app is True
    finally:
        db.close()


def test_ensure_skips_anonymous_user_without_creating_session(
    sqlite_session_factory, db_override
):
    from app.core.security import create_access_token

    TestingSession, _ = _setup(sqlite_session_factory, db_override)
    anon_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, "device-anon-ensure-123"))
    token = create_access_token(anon_id)
    r = client.post(
        "/api/v1/auth/session/ensure",
        json={"device_id": "device-anon-ensure-123"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["created"] is False
    db = TestingSession()
    try:
        assert db.execute(select(UserSession)).scalars().all() == []
    finally:
        db.close()
