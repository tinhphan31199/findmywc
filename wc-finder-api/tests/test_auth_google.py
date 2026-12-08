import json


def test_google_login_invalid_token():
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)
    r = client.post("/api/v1/auth/google", json={"id_token": "fake.token.here"})
    assert r.status_code == 401


def test_google_login_missing_body():
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)
    r = client.post("/api/v1/auth/google", json={})
    assert r.status_code == 422


def test_google_client_ids_from_secret_file():
    from app.core.google import google_client_ids, _ids_from_file
    ids = _ids_from_file("secrets/google_client_secret.json")
    assert ids and ids[0].endswith(".apps.googleusercontent.com")
    assert google_client_ids()


def test_google_login_audience_mismatch(monkeypatch):
    """Token hợp lệ nhưng aud không nằm trong allowed -> 401."""
    import app.api.routes.auth as auth_mod
    from fastapi.testclient import TestClient
    from app.main import app

    class FakeResp:
        status_code = 200
        def json(self):
            return {
                "sub": "google-sub-123",
                "email": "someone@gmail.com",
                "name": "Someone",
                "email_verified": True,
                "aud": "other-client.apps.googleusercontent.com",
            }

    monkeypatch.setattr(auth_mod.httpx, "get", lambda *a, **k: FakeResp())
    monkeypatch.setattr(auth_mod, "google_client_ids",
                        lambda: ["allowed.apps.googleusercontent.com"])
    client = TestClient(app)
    r = client.post("/api/v1/auth/google", json={"id_token": "x.y.z"})
    assert r.status_code == 401
    assert "audience" in r.json()["detail"]


def test_google_login_success_creates_user(monkeypatch, tmp_path):
    """Token hợp lệ -> tạo user + trả JWT (in-memory SQLite qua monkeypatch DB)."""
    import app.api.routes.auth as auth_mod
    from fastapi.testclient import TestClient
    from app.main import app
    from app.core.database import get_db
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.models.user import User
    from app.core.database import Base

    from sqlalchemy.pool import StaticPool

    # sqlite:// in-memory: mặc định mỗi connection 1 DB riêng -> cần StaticPool
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    # Chỉ tạo bảng users (Toilet dùng PostGIS Geography không tạo được trên SQLite).
    Base.metadata.create_all(engine, tables=[User.__table__])
    TestingSession = sessionmaker(bind=engine, autoflush=False)

    class FakeResp:
        status_code = 200
        def json(self):
            return {
                "sub": "google-sub-abc",
                "email": "newuser@gmail.com",
                "name": "New User",
                "email_verified": True,
                "aud": "allowed.apps.googleusercontent.com",
            }

    monkeypatch.setattr(auth_mod.httpx, "get", lambda *a, **k: FakeResp())
    monkeypatch.setattr(auth_mod, "google_client_ids",
                        lambda: ["allowed.apps.googleusercontent.com"])

    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    try:
        client = TestClient(app)
        r = client.post("/api/v1/auth/google", json={"id_token": "x.y.z"})
        assert r.status_code == 200, r.json()
        data = r.json()
        assert data["access_token"]
        assert data["refresh_token"]
        assert data["user"]["email"] == "newuser@gmail.com"
        # login lại lần 2 -> cùng user, không tạo mới
        r2 = client.post("/api/v1/auth/google", json={"id_token": "x.y.z"})
        assert r2.status_code == 200
        assert r2.json()["user"]["id"] == data["user"]["id"]
    finally:
        app.dependency_overrides.clear()
