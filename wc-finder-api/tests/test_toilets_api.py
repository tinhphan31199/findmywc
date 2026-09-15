from fastapi.testclient import TestClient
from app.main import app
from app.core.database import get_db
from app.api.routes import toilets as toilets_routes
client = TestClient(app)

def test_nearby_rejects_bad_coords():
    r = client.get("/api/v1/toilets/nearby?lat=999&lng=0")
    assert r.status_code == 422


def test_duplicates_rejects_bad_coords():
    r = client.get("/api/v1/toilets/duplicates?lat=999&lng=0")
    assert r.status_code == 422


def test_duplicates_total_matches_len(monkeypatch):
    app.dependency_overrides[get_db] = lambda: None
    try:
        monkeypatch.setattr(
            toilets_routes, "search_nearby", lambda *a, **k: [{"id": "1"}, {"id": "2"}]
        )
        r = client.get("/api/v1/toilets/duplicates?lat=10&lng=20")
        assert r.status_code == 200
        body = r.json()
        assert body["total"] == len(body["items"]) == 2
    finally:
        app.dependency_overrides.clear()
