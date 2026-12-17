from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
import app.api.routes.auth as auth_routes
from app.main import app
from app.core.database import SessionLocal
from app.models.user import User
from app.models.password_reset import PasswordReset

client = TestClient(app)

sent = {}


def _fake_send(to_email: str, code: str) -> None:
    sent[to_email] = code


def _cleanup(*emails: str):
    db = SessionLocal()
    try:
        users = db.query(User).filter(User.email.in_(emails)).all()
        for u in users:
            db.query(PasswordReset).filter(PasswordReset.user_id == u.id).delete()
            db.delete(u)
        db.commit()
    finally:
        db.close()


def _register(email: str, password: str = "secret123"):
    _cleanup(email)
    r = client.post("/api/v1/auth/register",
                    json={"email": email, "password": password})
    assert r.status_code == 200, r.text


def test_forgot_unknown_email_no_enumeration(monkeypatch):
    # Thiếu SMTP -> 503 cho MỌI email (kể cả email chưa đăng ký) để không lộ
    # email nào tồn tại trong hệ thống.
    monkeypatch.setattr(auth_routes, "send_reset_code", auth_routes.mailer_mod.send_reset_code)
    monkeypatch.setattr(auth_routes.mailer_mod, "smtp_configured", lambda: False)
    r = client.post("/api/v1/auth/forgot", json={"email": "nobody@wc.app"})
    assert r.status_code == 503


def test_forgot_without_smtp_returns_503():
    email = "nosmtp@wc.app"
    _register(email)
    try:
        r = client.post("/api/v1/auth/forgot", json={"email": email})
        assert r.status_code == 503
    finally:
        _cleanup(email)


def test_reset_happy_path(monkeypatch):
    email = "happy@wc.app"
    _register(email)
    monkeypatch.setattr(auth_routes, "send_reset_code", _fake_send)
    monkeypatch.setattr(auth_routes.secrets, "randbelow", lambda n: 11111)
    try:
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
    finally:
        _cleanup(email)


def test_reset_wrong_code_401(monkeypatch):
    email = "wrongcode@wc.app"
    _register(email)
    monkeypatch.setattr(auth_routes, "send_reset_code", _fake_send)
    try:
        assert client.post("/api/v1/auth/forgot", json={"email": email}).status_code == 200
        r = client.post("/api/v1/auth/reset", json={
            "email": email, "code": "000000", "new_password": "newpass1"})
        assert r.status_code == 401
    finally:
        _cleanup(email)


def test_reset_expired_code_401(monkeypatch):
    email = "expired@wc.app"
    _register(email)
    monkeypatch.setattr(auth_routes, "send_reset_code", _fake_send)
    monkeypatch.setattr(auth_routes.secrets, "randbelow", lambda n: 22222)
    try:
        assert client.post("/api/v1/auth/forgot", json={"email": email}).status_code == 200
        db = SessionLocal()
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
    finally:
        _cleanup(email)
