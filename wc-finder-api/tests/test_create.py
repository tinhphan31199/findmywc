from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_create_requires_auth():
    r = client.post("/api/v1/toilets", json={"latitude": 10.77, "longitude": 106.70})
    assert r.status_code in (401, 403)
