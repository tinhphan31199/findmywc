"""AI endpoints (describe, ai-scan) yêu cầu tài khoản đã đăng ký."""
import uuid

from fastapi.testclient import TestClient

from app.main import app
from app.core.security import create_access_token

client = TestClient(app)


def _bearer(tok: str) -> dict:
    return {"Authorization": f"Bearer {tok}"}


def _anon_token() -> str:
    return create_access_token(str(uuid.uuid5(uuid.NAMESPACE_DNS, "device-anon-1234")))


def _make_users(TestingSession, emails):
    db = TestingSession()
    users = [UserFactory(e) for e in emails]
    db.add_all(users)
    db.commit()
    ids = [str(u.id) for u in users]
    db.close()
    return ids


def UserFactory(email: str):
    from app.models.user import User
    return User(email=email, name=email.split("@")[0])


def _db_dep(TestingSession):
    def override_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()
    return override_db


class _ToiletStub:
    def __init__(self, tid):
        self.id = tid
        self.content = "Mô tả sẵn"
        self.name = "WC Test"
        self.address = "1 Lê Lợi"
        self.toilet_type = None


class _HybridDB:
    """User lấy từ SQLite; Toilet trả stub (bảng toilets dùng PostGIS)."""

    def __init__(self, session, toilet):
        self.session = session
        self.toilet = toilet

    def get(self, model, ident):
        from app.models.toilet import Toilet
        if model is Toilet:
            return self.toilet if str(ident) == str(self.toilet.id) else None
        return self.session.get(model, ident)

    def __getattr__(self, name):
        return getattr(self.session, name)


def test_describe_auth_rules(sqlite_session_factory, db_override, monkeypatch):
    from app.models.user import User
    TestingSession = sqlite_session_factory([User.__table__])
    (uid,) = _make_users(TestingSession, ["desc@example.com"])
    tid = uuid.uuid4()
    toilet = _ToiletStub(tid)
    monkeypatch.setattr("app.api.routes.toilet_ai.gemini_service.describe_toilet",
                        lambda *a, **k: (_ for _ in ()).throw(AssertionError("phải cached")))

    def override_db():
        s = TestingSession()
        try:
            yield _HybridDB(s, toilet)
        finally:
            s.close()

    db_override(override_db)
    url = f"/api/v1/toilets/{tid}/describe"
    # Không token -> 401
    assert client.post(url).status_code == 401
    # Token rác -> 401
    assert client.post(url, headers=_bearer("not-a-jwt")).status_code == 401
    # Token ẩn danh (không có hàng trong users) -> 403
    assert client.post(url, headers=_bearer(_anon_token())).status_code == 403
    # Tài khoản đã đăng ký -> 200
    r = client.post(url, headers=_bearer(create_access_token(uid)))
    assert r.status_code == 200, r.text
    assert r.json() == {"id": str(tid), "content": "Mô tả sẵn", "cached": True}


def test_ai_scan_auth_rules(sqlite_session_factory, db_override, monkeypatch):
    from app.models.user import User
    from app.api.routes import ai_scan as ai_scan_routes
    TestingSession = sqlite_session_factory([User.__table__])
    uid1, uid2 = _make_users(TestingSession, ["scan1@example.com", "scan2@example.com"])
    db_override(_db_dep(TestingSession))
    monkeypatch.setattr(
        ai_scan_routes.gemini_service, "scan_toilets",
        lambda location, lat=None, lng=None, limit=10, *a, **k: {
            "location": location, "items": [], "total": 0, "raw_text": "",
        },
    )
    body = {"location": "Quận 1, TP. Hồ Chí Minh"}
    # Không token / token rác -> 401; token ẩn danh -> 403
    assert client.post("/api/v1/toilets/ai-scan", json=body).status_code == 401
    assert client.post("/api/v1/toilets/ai-scan", json=body,
                       headers=_bearer("bad-token")).status_code == 401
    assert client.post("/api/v1/toilets/ai-scan", json=body,
                       headers=_bearer(_anon_token())).status_code == 403
    # User đã đăng ký -> 202 + poll được job của mình.
    tok1 = create_access_token(uid1)
    r = client.post("/api/v1/toilets/ai-scan", json=body, headers=_bearer(tok1))
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    j = client.get(f"/api/v1/toilets/ai-scan/jobs/{job_id}", headers=_bearer(tok1))
    assert j.status_code == 200, j.text
    assert j.json()["status"] == "done"
    # User khác -> 404; ẩn danh -> 403; không token -> 401.
    tok2 = create_access_token(uid2)
    assert client.get(f"/api/v1/toilets/ai-scan/jobs/{job_id}",
                      headers=_bearer(tok2)).status_code == 404
    assert client.get(f"/api/v1/toilets/ai-scan/jobs/{job_id}",
                      headers=_bearer(_anon_token())).status_code == 403
    assert client.get(f"/api/v1/toilets/ai-scan/jobs/{job_id}").status_code == 401
