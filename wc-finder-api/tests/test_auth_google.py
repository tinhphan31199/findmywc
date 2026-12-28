def test_google_login_invalid_token(monkeypatch, client):
    """Token không hợp lệ -> 401; chặn gọi mạng thật tới Google tokeninfo."""
    import app.api.routes.auth as auth_mod

    class FakeResp:
        status_code = 400

        def json(self):
            return {"error_description": "Invalid Value"}

    monkeypatch.setattr(auth_mod.httpx, "get", lambda *a, **k: FakeResp())
    r = client.post("/api/v1/auth/google", json={"id_token": "fake.token.here"})
    assert r.status_code == 401
    assert "Invalid Value" in r.json()["detail"]


def test_google_login_missing_body(client):
    r = client.post("/api/v1/auth/google", json={})
    assert r.status_code == 422


def test_google_client_ids_from_secret_file(tmp_path, monkeypatch):
    """Dùng file secret giả trong tmp_path, không đọc secrets/ thật."""
    import json
    from app.core import config, google

    secret = tmp_path / "client_secret.json"
    secret.write_text(json.dumps({
        "web": {"client_id": "web-client.apps.googleusercontent.com"},
        "installed": {"client_id": "android-client.apps.googleusercontent.com"},
    }))
    ids = google._ids_from_file(str(secret))
    assert ids == [
        "web-client.apps.googleusercontent.com",
        "android-client.apps.googleusercontent.com",
    ]
    st = config.Settings(_env_file=None)
    st.GOOGLE_CLIENT_IDS = ""
    st.GOOGLE_CLIENT_SECRET_FILE = str(secret)
    monkeypatch.setattr(google, "get_settings", lambda: st)
    google.google_client_ids.cache_clear()
    try:
        assert google.google_client_ids() == ids
    finally:
        google.google_client_ids.cache_clear()


def test_google_client_ids_missing_file_raises(tmp_path):
    import pytest
    from app.core.google import GoogleConfigError, _ids_from_file
    with pytest.raises(GoogleConfigError):
        _ids_from_file(str(tmp_path / "missing.json"))


def test_google_login_audience_mismatch(monkeypatch, client):
    """Token hợp lệ nhưng aud không nằm trong allowed -> 401."""
    import app.api.routes.auth as auth_mod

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
    r = client.post("/api/v1/auth/google", json={"id_token": "x.y.z"})
    assert r.status_code == 401
    assert "audience" in r.json()["detail"]


def test_google_login_success_creates_user(monkeypatch, client, sqlite_session_factory, db_override):
    """Token hợp lệ -> tạo user + trả JWT (in-memory SQLite qua monkeypatch DB)."""
    import app.api.routes.auth as auth_mod
    from app.models.user import User
    from app.models.user_session import UserSession

    # Chỉ tạo bảng users (Toilet dùng PostGIS Geography không tạo được trên SQLite).
    TestingSession = sqlite_session_factory([User.__table__, UserSession.__table__])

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

    db_override(override_db)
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
