from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_presign_requires_auth():
    r = client.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"})
    assert r.status_code in (401, 403)

def test_presign_501_without_storage(monkeypatch):
    from app.core import config
    monkeypatch.setattr(config.get_settings(), "S3_ENDPOINT", None)
    from app.core.security import create_token
    tok = create_token("u1")
    r = client.post("/api/v1/uploads/presign", json={"content_type": "image/jpeg"},
                    headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 501
