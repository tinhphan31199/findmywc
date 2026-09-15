from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_nearby_rejects_bad_coords():
    r = client.get("/api/v1/toilets/nearby?lat=999&lng=0")
    assert r.status_code == 422
