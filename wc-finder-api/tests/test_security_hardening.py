import uuid

import pytest
from starlette.requests import Request


def _req(peer="127.0.0.1", headers=None, path="/", scheme="http", host="api.example.com"):
    hdrs = [(b"host", host.encode())]
    for k, v in (headers or {}).items():
        hdrs.append((k.lower().encode(), v.encode()))
    scope = {
        "type": "http",
        "method": "GET",
        "path": path,
        "scheme": scheme,
        "headers": hdrs,
        "query_string": b"",
        "client": (peer, 12345) if peer else None,
    }
    return Request(scope)


def test_client_key_only_trusts_proxy_headers_from_trusted_peer():
    from app.core.rate_limit import _client_key

    # Peer công khai: bỏ qua header giả mạo.
    r = _req(peer="1.2.3.4", headers={"X-Forwarded-For": "9.9.9.9", "CF-Connecting-IP": "8.8.8.8"})
    assert _client_key(r) == "1.2.3.4"
    # Peer là loopback/proxy nội bộ: tin CF-Connecting-IP.
    r = _req(peer="127.0.0.1", headers={"CF-Connecting-IP": "8.8.8.8"})
    assert _client_key(r) == "8.8.8.8"
    # Không có CF -> lấy hop phải cùng của X-Forwarded-For (phần proxy thấy).
    r = _req(peer="127.0.0.1", headers={"X-Forwarded-For": "9.9.9.9, 5.6.7.8"})
    assert _client_key(r) == "5.6.7.8"
    # CF rác -> fallback XFF.
    r = _req(peer="127.0.0.1", headers={"CF-Connecting-IP": "not-an-ip", "X-Forwarded-For": "5.6.7.8"})
    assert _client_key(r) == "5.6.7.8"


def test_extract_internal_key_accepts_only_internal_photo_keys():
    from app.api.routes.uploads import _extract_internal_key

    tid = str(uuid.uuid4())
    key = f"toilets/{tid}.jpg"
    assert _extract_internal_key(key, "wc-finder") == key
    assert _extract_internal_key(f"https://s3.example.com/wc-finder/{key}", "wc-finder") == key
    assert _extract_internal_key(
        f"https://api.example.com/api/v1/photos/view?key=toilets%2F{tid}.jpg", "wc-finder") == key
    for bad in (
        "https://evil.example/x.jpg",
        "toilets/../secret.jpg",
        f"toilets/{tid}.exe",
        f"other/{tid}.jpg",
        f"https://s3.example.com/other-bucket/{key}",
        "",
    ):
        assert _extract_internal_key(bad, "wc-finder") is None


def test_asset_base_prod_restricts_to_same_origin_or_allowlist(monkeypatch):
    from app.core import config
    import app.api.routes.uploads as uploads

    st = config.Settings()
    st.ENVIRONMENT = "production"
    st.ASSET_BASE_ALLOWLIST = ""
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    req = _req(host="api.example.com", scheme="https")
    # Origin lạ -> fallback về origin của request.
    assert uploads._asset_base(req, "https://evil.example") == "https://api.example.com"
    # Cùng origin (kể cả kèm /api/v1) -> chấp nhận.
    assert uploads._asset_base(req, "https://api.example.com/api/v1") == "https://api.example.com"
    # Origin có userinfo/query/path lạ -> từ chối.
    assert uploads._asset_base(req, "https://evil@api.example.com") == "https://api.example.com"
    assert uploads._asset_base(req, "https://api.example.com/?x=1") == "https://api.example.com"
    # Allowlist rõ ràng -> cho phép origin CDN.
    st.ASSET_BASE_ALLOWLIST = "https://cdn.example.com"
    assert uploads._asset_base(req, "https://cdn.example.com") == "https://cdn.example.com"


def test_add_photo_rejects_external_url(monkeypatch, auth_override, db_override):
    from fastapi.testclient import TestClient
    from app.core import config
    from app.main import app
    import app.api.routes.uploads as uploads

    auth_override("u1")
    db_override(type("FakeDB", (), {"get": lambda self, model, tid: object()})())
    st = config.Settings()
    st.S3_ENDPOINT = "http://minio:9000"
    st.S3_BUCKET = "wc-finder"
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    c = TestClient(app)
    r = c.post(f"/api/v1/toilets/{uuid.uuid4()}/photos",
               json={"url": "https://evil.example/photo.jpg"})
    assert r.status_code == 422


def test_presign_requires_registered_user(monkeypatch, auth_override, db_override):
    from fastapi.testclient import TestClient
    from app.core import config
    from app.main import app
    import app.api.routes.uploads as uploads

    auth_override("device:anonymous-token")
    db_override(None)
    st = config.Settings()
    st.S3_ENDPOINT = "http://minio:9000"
    st.S3_BUCKET = "wc-finder"
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    c = TestClient(app)
    r = c.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"})
    assert r.status_code == 403


def test_ai_scan_job_owner_only(monkeypatch, sqlite_session_factory, db_override):
    from fastapi.testclient import TestClient
    from app.core.security import create_token
    from app.main import app
    from app.api.routes import ai_scan as ai_scan_routes
    from app.models.user import User

    monkeypatch.setattr(
        ai_scan_routes.gemini_service, "scan_toilets",
        lambda location, lat=None, lng=None, limit=10, *a, **k: {
            "location": location, "items": [], "total": 0, "raw_text": "",
        },
    )
    TestingSession = sqlite_session_factory([User.__table__])
    setup_db = TestingSession()
    u1 = User(email="owner1@example.com", name="Owner 1")
    u2 = User(email="owner2@example.com", name="Owner 2")
    setup_db.add_all([u1, u2])
    setup_db.commit()
    uid1, uid2 = str(u1.id), str(u2.id)
    setup_db.close()

    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    db_override(override_db)
    c = TestClient(app)
    tok1 = create_token(uid1)
    tok2 = create_token(uid2)
    r = c.post("/api/v1/toilets/ai-scan", json={"location": "Quận 1"},
               headers={"Authorization": f"Bearer {tok1}"})
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    # Chủ job xem được.
    assert c.get(f"/api/v1/toilets/ai-scan/jobs/{job_id}",
                 headers={"Authorization": f"Bearer {tok1}"}).status_code == 200
    # Người khác -> 404 (không lộ job tồn tại).
    assert c.get(f"/api/v1/toilets/ai-scan/jobs/{job_id}",
                 headers={"Authorization": f"Bearer {tok2}"}).status_code == 404


def test_auth_schema_bounds():
    from pydantic import ValidationError
    from app.schemas.auth import DeviceBody, RegisterBody

    with pytest.raises(ValidationError):
        DeviceBody(device_id="short")
    with pytest.raises(ValidationError):
        DeviceBody(device_id="x" * 129)
    with pytest.raises(ValidationError):
        RegisterBody(email="not-an-email", password="secret123")
    with pytest.raises(ValidationError):
        RegisterBody(email="a@b.co", password="x" * 129)


def _prod_settings(**overrides):
    from app.core import config

    st = config.Settings(_env_file=None)
    st.ENVIRONMENT = "production"
    st.JWT_SECRET = "prod-jwt-secret-not-default"
    st.S3_SECRET_KEY = "prod-s3-secret-not-default"
    st.CORS_ORIGINS = ""
    # Production bắt buộc khai báo TRUSTED_PROXY_IPS tường minh.
    st.TRUSTED_PROXY_IPS = "10.0.0.0/8"
    for key, value in overrides.items():
        setattr(st, key, value)
    return st


def test_validate_production_settings_allows_mobile_only_without_cors():
    from app.core import config

    # App mobile không cần CORS; production rỗng = tắt CORS thay vì fail-fast.
    config.validate_production_settings(_prod_settings())


def test_validate_production_settings_rejects_wildcard_cors():
    from app.core import config

    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        config.validate_production_settings(_prod_settings(CORS_ORIGINS="*"))


def test_validate_production_settings_requires_real_secrets():
    from app.core import config

    with pytest.raises(RuntimeError) as exc:
        config.validate_production_settings(
            _prod_settings(JWT_SECRET="dev-only-change-me", S3_SECRET_KEY="minio12345")
        )
    msg = str(exc.value)
    assert "JWT_SECRET" in msg
    assert "S3_SECRET_KEY" in msg
    assert "CORS_ORIGINS" not in msg
