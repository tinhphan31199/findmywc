from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
import pytest

import app.api.routes.auth as auth_routes
from app.main import app
from app.models.password_reset import PasswordReset
from app.models.user import User
from app.models.user_session import UserSession

client = TestClient(app)

sent = {}


@pytest.fixture(autouse=True)
def _disable_rate_limit():
    from app.core.rate_limit import limiter

    prev = limiter.enabled
    limiter.enabled = False
    try:
        yield
    finally:
        limiter.enabled = prev


@pytest.fixture
def db_env(sqlite_session_factory, db_override, monkeypatch):
    """Cô lập DB SQLite và stub cache để test không chạm DB/Redis thật."""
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

    TestingSession = sqlite_session_factory(
        [User.__table__, PasswordReset.__table__, UserSession.__table__]
    )

    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    db_override(override_db)
    return TestingSession


def _fake_send(to_email: str, code: str) -> None:
    sent[to_email] = code


def _register(email: str, password: str = "secret123"):
    r = client.post("/api/v1/auth/register",
                    json={"email": email, "password": password})
    assert r.status_code == 200, r.text


def test_forgot_unknown_email_no_enumeration(db_env, monkeypatch):
    # Thiếu SMTP -> 503 cho MỌI email (kể cả email chưa đăng ký) để không lộ
    # email nào tồn tại trong hệ thống.
    monkeypatch.setattr(auth_routes, "send_reset_code", auth_routes.mailer_mod.send_reset_code)
    monkeypatch.setattr(auth_routes.mailer_mod, "smtp_configured", lambda: False)
    r = client.post("/api/v1/auth/forgot", json={"email": "nobody@wc.app"})
    assert r.status_code == 503


def test_forgot_without_smtp_returns_503(db_env):
    email = "nosmtp@wc.app"
    _register(email)
    r = client.post("/api/v1/auth/forgot", json={"email": email})
    assert r.status_code == 503


def test_reset_happy_path(db_env, monkeypatch):
    email = "happy@wc.app"
    _register(email)
    monkeypatch.setattr(auth_routes, "send_reset_code", _fake_send)
    monkeypatch.setattr(auth_routes.secrets, "randbelow", lambda n: 11111)
    assert client.post("/api/v1/auth/forgot", json={"email": email}).status_code == 200
    assert sent[email] == "111111"
    r = client.post("/api/v1/auth/reset", json={
        "email": email, "code": "111111", "new_password": "newpass1"})
    assert r.status_code == 200, r.text
    # New password works, old one doesn't.
    assert client.post("/api/v1/auth/login",
                       json={"email": email, "password": "newpass1"}).status_code == 200
    assert client.post("/api/v1/auth/login",
                       json={"email": email, "password": "secret123"}).status_code == 401
    # Code can't be reused.
    r = client.post("/api/v1/auth/reset", json={
        "email": email, "code": "111111", "new_password": "another1"})
    assert r.status_code == 401


def test_reset_wrong_code_401(db_env, monkeypatch):
    email = "wrongcode@wc.app"
    _register(email)
    monkeypatch.setattr(auth_routes, "send_reset_code", _fake_send)
    assert client.post("/api/v1/auth/forgot", json={"email": email}).status_code == 200
    r = client.post("/api/v1/auth/reset", json={
        "email": email, "code": "000000", "new_password": "newpass1"})
    assert r.status_code == 401


def test_reset_expired_code_401(db_env, monkeypatch):
    email = "expired@wc.app"
    _register(email)
    monkeypatch.setattr(auth_routes, "send_reset_code", _fake_send)
    monkeypatch.setattr(auth_routes.secrets, "randbelow", lambda n: 22222)
    assert client.post("/api/v1/auth/forgot", json={"email": email}).status_code == 200
    db = db_env()
    try:
        user = db.query(User).filter(User.email == email).first()
        row = db.query(PasswordReset).filter(
            PasswordReset.user_id == user.id).order_by(
            PasswordReset.created_at.desc()).first()
        row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    finally:
        db.close()
    r = client.post("/api/v1/auth/reset", json={
        "email": email, "code": "122222", "new_password": "newpass1"})
    assert r.status_code == 401
