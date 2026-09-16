from fastapi.testclient import TestClient
from app.main import app
from app.api.routes import ai_scan as ai_scan_routes

client = TestClient(app)


def test_ai_scan_validation():
    r = client.post("/api/v1/toilets/ai-scan", json={"location": "x"})
    assert r.status_code == 422  # min_length=2


def test_ai_scan_ok_mocked(monkeypatch):
    monkeypatch.setattr(
        ai_scan_routes.gemini_service, "scan_toilets",
        lambda location, lat=None, lng=None, limit=10, *a, **k: {
            "location": location,
            "items": [{"name": "WC Test", "address": "123",
                       "opening_hours": "06:00-22:00",
                       "description": "Miễn phí"}],
            "total": 1,
            "raw_text": "raw",
        },
    )
    r = client.post("/api/v1/toilets/ai-scan",
                    json={"location": "Quận 1, TP. Hồ Chí Minh"})
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 1
    assert body["items"][0]["name"] == "WC Test"


def test_ai_scan_no_key_returns_503(monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("GEMINI_API_KEY chưa được cấu hình")
    monkeypatch.setattr(ai_scan_routes.gemini_service, "scan_toilets", boom)
    r = client.post("/api/v1/toilets/ai-scan",
                    json={"location": "Quận 1, TP. Hồ Chí Minh"})
    assert r.status_code == 503


def test_extract_json_handles_fences():
    from app.services.gemini_service import _extract_json, _normalize_items
    data = _extract_json('```json\n{"toilets": [{"name": "A"}]}\n```')
    items = _normalize_items(data, 10)
    assert items and items[0]["name"] == "A"
    assert _normalize_items(_extract_json("not json"), 10) == []
