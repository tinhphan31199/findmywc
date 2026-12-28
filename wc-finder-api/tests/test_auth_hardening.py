"""Hardening auth: refresh user-exists, dummy verify, IP-scoped lockout, min len."""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _db_dep(TestingSession):
    def override_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()
    return override_db


def test_refresh_rejects_deleted_account(sqlite_session_factory, db_override):
    from app.core.security import create_access_token, create_refresh_token
    from app.models.user import User

    TestingSession = sqlite_session_factory([User.__table__])
    db = TestingSession()
    user = User(email="gone@example.com", name="Gone", password_hash="x")
    db.add(user)
    db.commit()
    uid = str(user.id)
    db.close()
    db_override(_db_dep(TestingSession))

    refresh_tok = create_refresh_token(uid)
    # Tài khoản còn tồn tại -> 200.
    r = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_tok})
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]
    assert create_access_token(uid)

    # Xoá tài khoản -> refresh bị từ chối 401.
    db = TestingSession()
    row = db.get(User, uuid.UUID(uid))
    db.delete(row)
    db.commit()
    db.close()
    r2 = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_tok})
    assert r2.status_code == 401
    # Token có sub không phải UUID -> 401, không crash.
    bad_sub = create_refresh_token("device-abc")
    r3 = client.post("/api/v1/auth/refresh", json={"refresh_token": bad_sub})
    assert r3.status_code == 401


def _fake_lockout_store(monkeypatch):
    """Thay Redis raw_* bằng dict trong memory (offline, deterministic)."""
    import app.api.routes.auth as auth_routes

    store: dict[str, str] = {}

    def fake_get(key):
        return store.get(key)

    def fake_incr(key, ttl):
        n = int(store.get(key, 0)) + 1
        store[key] = str(n)
        return n

    def fake_delete(key):
        store.pop(key, None)

    monkeypatch.setattr(auth_routes, "raw_get", fake_get)
    monkeypatch.setattr(auth_routes, "raw_incr", fake_incr)
    monkeypatch.setattr(auth_routes, "raw_delete", fake_delete)
    return store


def test_login_unknown_email_401_and_dummy_verify(
    monkeypatch, sqlite_session_factory, db_override
):
    import app.api.routes.auth as auth_routes
    from app.models.user import User

    TestingSession = sqlite_session_factory([User.__table__])
    db_override(_db_dep(TestingSession))
    _fake_lockout_store(monkeypatch)
    calls = []
    monkeypatch.setattr(auth_routes, "dummy_verify", lambda pw: calls.append(pw))
    r = client.post("/api/v1/auth/login",
                    json={"email": "nobody@example.com", "password": "secret-123"})
    assert r.status_code == 401
    assert r.json()["detail"] == "invalid email or password"
    assert calls == ["secret-123"]


def test_login_existing_email_wrong_password_uses_verify_not_dummy(
    monkeypatch, sqlite_session_factory, db_override
):
    import app.api.routes.auth as auth_routes
    from app.core.passwords import hash_password
    from app.models.user import User

    TestingSession = sqlite_session_factory([User.__table__])
    db = TestingSession()
    db.add(User(email="real@example.com", name="Real",
                password_hash=hash_password("right-password")))
    db.commit()
    db.close()
    db_override(_db_dep(TestingSession))
    store = _fake_lockout_store(monkeypatch)
    dummy_calls = []
    monkeypatch.setattr(auth_routes, "dummy_verify",
                        lambda pw: dummy_calls.append(pw))
    r = client.post("/api/v1/auth/login",
                    json={"email": "real@example.com", "password": "wrong-password"})
    assert r.status_code == 401
    assert dummy_calls == []
    assert len(store) == 1


def test_forgot_unknown_email_dummy_verify_and_200(
    monkeypatch, sqlite_session_factory, db_override
):
    import app.api.routes.auth as auth_routes
    from app.models.user import User

    TestingSession = sqlite_session_factory([User.__table__])
    db_override(_db_dep(TestingSession))
    # Thay hàm gửi mail để bỏ qua kiểm tra SMTP configured.
    monkeypatch.setattr(auth_routes, "send_reset_code", lambda *a, **k: None)
    calls = []
    monkeypatch.setattr(auth_routes, "dummy_verify", lambda val: calls.append(val))
    r = client.post("/api/v1/auth/forgot", json={"email": "ghost@example.com"})
    assert r.status_code == 200
    assert r.json() == {"ok": True}
    assert calls == ["ghost@example.com"]


def test_lockout_key_is_scoped_by_email_and_ip():
    import app.api.routes.auth as auth_routes

    k1 = auth_routes._fail_key("victim@example.com", "1.2.3.4")
    k2 = auth_routes._fail_key("victim@example.com", "5.6.7.8")
    assert k1 != k2
    assert k1.startswith("auth:fail:")
    assert k1 == auth_routes._fail_key("victim@example.com", "1.2.3.4")


def test_login_lockout_isolated_per_client_ip(
    monkeypatch, sqlite_session_factory, db_override
):
    import app.api.routes.auth as auth_routes
    from app.core.passwords import hash_password
    from app.models.user import User
    from app.models.user_session import UserSession

    TestingSession = sqlite_session_factory([User.__table__, UserSession.__table__])
    db = TestingSession()
    db.add(User(email="lock@example.com", name="Lock",
                password_hash=hash_password("correct-password")))
    db.commit()
    db.close()
    db_override(_db_dep(TestingSession))
    store = _fake_lockout_store(monkeypatch)
    ip = {"value": "1.1.1.1"}
    monkeypatch.setattr(auth_routes, "_client_key", lambda request: ip["value"])

    for _ in range(auth_routes.LOGIN_FAIL_LIMIT):
        r = client.post("/api/v1/auth/login",
                        json={"email": "lock@example.com", "password": "wrong-pass"})
        assert r.status_code == 401, r.text
    # IP A bị khoá: đúng mật khẩu vẫn 429.
    r = client.post("/api/v1/auth/login",
                    json={"email": "lock@example.com", "password": "correct-password"})
    assert r.status_code == 429

    # Cùng email từ IP B: không bị ảnh hưởng bởi khoá của IP A -> đăng nhập được.
    ip["value"] = "2.2.2.2"
    r2 = client.post("/api/v1/auth/login",
                     json={"email": "lock@example.com", "password": "correct-password"})
    assert r2.status_code == 200, r2.text
    assert r2.json()["user"]["email"] == "lock@example.com"
    # Key của IP A vẫn còn trong store (chỉ key IP B bị xoá khi thành công).
    assert auth_routes._fail_key("lock@example.com", "1.1.1.1") in store
    assert auth_routes._fail_key("lock@example.com", "2.2.2.2") not in store


def test_password_schema_min_length_8():
    from pydantic import ValidationError
    from app.schemas.auth import LoginBody, RegisterBody, ResetBody

    with pytest.raises(ValidationError):
        RegisterBody(email="a@b.co", password="1234567")
    RegisterBody(email="a@b.co", password="12345678")
    with pytest.raises(ValidationError):
        ResetBody(email="a@b.co", code="123456", new_password="1234567")
    ResetBody(email="a@b.co", code="123456", new_password="12345678")
    # Login vẫn permissive cho tài khoản cũ (mật khẩu 6-7 ký tự).
    LoginBody(email="a@b.co", password="123456")


def test_register_and_reset_route_reject_short_password(
    sqlite_session_factory, db_override
):
    from app.models.user import User

    TestingSession = sqlite_session_factory([User.__table__])
    db_override(_db_dep(TestingSession))
    r = client.post("/api/v1/auth/register",
                    json={"email": "new@example.com", "password": "short77"})
    assert r.status_code == 422
    r2 = client.post("/api/v1/auth/reset",
                     json={"email": "new@example.com", "code": "123456",
                           "new_password": "short77"})
    assert r2.status_code == 422


def test_pbkdf2_iterations_recorded_in_hash_and_old_hashes_verify():
    import hashlib
    from app.core import passwords

    # Đã bump iterations và hash lưu kèm số vòng riêng.
    assert passwords._ITERATIONS >= 600_000
    stored = passwords.hash_password("new-password-123")
    parts = stored.split("$")
    assert parts[0] == "pbkdf2"
    assert int(parts[1]) == passwords._ITERATIONS
    assert passwords.verify_password("new-password-123", stored)
    assert not passwords.verify_password("wrong", stored)
    # Hash cũ (210k vòng) vẫn verify được nhờ đọc iterations từ chuỗi lưu.
    salt = b"0123456789abcdef"
    old_iters = 210_000
    dk = hashlib.pbkdf2_hmac("sha256", b"old-password-6", salt, old_iters)
    old_stored = f"pbkdf2${old_iters}${salt.hex()}${dk.hex()}"
    assert passwords.verify_password("old-password-6", old_stored)
    assert not passwords.verify_password("old-password-7", old_stored)
