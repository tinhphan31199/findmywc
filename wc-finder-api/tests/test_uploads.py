from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_presign_requires_auth():
    r = client.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"})
    assert r.status_code in (401, 403)

def test_presign_501_without_storage(monkeypatch, db_override):
    import uuid
    from types import SimpleNamespace
    from app.core import config
    import app.api.routes.uploads as uploads
    uid = uuid.uuid4()
    user = SimpleNamespace(id=uid, email="u1@example.com", name="U1")

    class FakeDB:
        def get(self, model, tid):
            return user if tid == uid else None

    db_override(FakeDB())
    st = config.Settings()
    st.S3_ENDPOINT = None
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    from app.core.security import create_token
    tok = create_token(str(uid))
    r = client.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"},
                    headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 501


def test_presign_anonymous_token_403(monkeypatch):
    from app.core import config
    import app.api.routes.uploads as uploads
    st = config.Settings()
    st.S3_ENDPOINT = "http://minio:9000"
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    from app.core.security import create_token
    import uuid as _uuid
    anon = str(_uuid.uuid5(_uuid.NAMESPACE_DNS, "device-abcdefgh"))
    tok = create_token(anon)
    r = client.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"},
                    headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 403
