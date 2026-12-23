from fastapi.testclient import TestClient
from app.main import app
from app.api.routes import ai_scan as ai_scan_routes

client = TestClient(app)


def test_ai_scan_validation(registered_user_override):
    registered_user_override()
    r = client.post("/api/v1/toilets/ai-scan", json={"location": "x"})
    assert r.status_code == 422  # min_length=2


def test_ai_scan_ok_mocked(monkeypatch, registered_user_override):
    registered_user_override()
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
    # Async job: trả 202 + job_id ngay, worker chạy nền.
    assert r.status_code == 202
    job_id = r.json()["job_id"]
    # TestClient chờ background task xong -> poll ra done.
    j = client.get(f"/api/v1/toilets/ai-scan/jobs/{job_id}")
    assert j.status_code == 200
    body = j.json()
    assert body["status"] == "done"
    assert body["total"] == 1
    assert body["items"][0]["name"] == "WC Test"


def test_ai_scan_job_not_found(registered_user_override):
    registered_user_override()
    r = client.get("/api/v1/toilets/ai-scan/jobs/no-such-job")
    assert r.status_code == 404


def test_ai_scan_no_key_returns_503(monkeypatch, registered_user_override):
    registered_user_override()
    def boom(*a, **k):
        raise RuntimeError("GEMINI_API_KEY chưa được cấu hình")
    monkeypatch.setattr(ai_scan_routes.gemini_service, "scan_toilets", boom)
    r = client.post("/api/v1/toilets/ai-scan",
                    json={"location": "Quận 1, TP. Hồ Chí Minh"})
    assert r.status_code == 202
    j = client.get(f"/api/v1/toilets/ai-scan/jobs/{r.json()['job_id']}")
    assert j.status_code == 200
    assert j.json()["status"] == "failed"
    assert j.json()["error"] == "Tính năng AI chưa được cấu hình"


def test_extract_json_handles_fences():
    from app.services.gemini_service import _extract_json, _normalize_items
    data = _extract_json('```json\n{"toilets": [{"name": "A"}]}\n```')
    items = _normalize_items(data, 10)
    assert items and items[0]["name"] == "A"
    assert _normalize_items(_extract_json("not json"), 10) == []


def test_prompt_requires_coordinates_per_item():
    from app.services import gemini_service
    assert "coordinates" in gemini_service.PROMPT_TEMPLATE
    assert "latitude" in gemini_service.PROMPT_TEMPLATE


def test_normalize_standardizes_coordinates():
    from app.services.gemini_service import _normalize_items
    data = {"toilets": [
        {"name": "A", "coordinates": "10.77, 106.70"},
        {"name": "B", "coordinates": [106.70, 10.77]},  # lng,lat -> đảo lại
        {"name": "C"},  # thiếu -> None
        {"name": "D", "coordinates": "không rõ"},  # rác -> None
    ]}
    items = _normalize_items(data, 10)
    assert items[0]["coordinates"] == [10.77, 106.70]
    assert items[1]["coordinates"] == [10.77, 106.70]
    assert items[2]["coordinates"] is None
    assert items[3]["coordinates"] is None


def test_fill_missing_coordinates(monkeypatch):
    import app.services.gemini_service as gs
    import app.workers.province_sync as ps

    def fake_geocode(q):
        assert "WC" in q or "Le Loi" in q
        return (10.77, 106.70)

    monkeypatch.setattr(ps, "geocode_place", fake_geocode)
    items = [
        {"name": "WC A", "address": "Le Loi, Q1", "coordinates": None},
        {"name": "WC B", "address": "Ben Thanh", "coordinates": [10.78, 106.69]},
    ]
    filled = gs._fill_missing_coordinates(items, "Quan 1")
    assert filled == 1
    assert items[0]["coordinates"] == [10.77, 106.70]
    assert items[1]["coordinates"] == [10.78, 106.69]  # có sẵn: giữ nguyên


def test_fill_missing_coordinates_respects_max_fill(monkeypatch):
    import app.services.gemini_service as gs
    import app.workers.province_sync as ps

    calls: list[str] = []
    monkeypatch.setattr(
        ps, "geocode_place",
        lambda q: (calls.append(q) or (10.0, 106.0)),
    )
    items = [{"name": f"WC {i}", "address": f"Addr {i}",
              "coordinates": None} for i in range(10)]
    filled = gs._fill_missing_coordinates(items, "Q1", max_fill=3)
    assert filled == 3
    assert len(calls) == 3
    assert items[3]["coordinates"] is None  # vượt quota fill: bỏ qua


def test_fill_missing_coordinates_fail_soft(monkeypatch):
    import app.services.gemini_service as gs
    import app.workers.province_sync as ps

    def boom(q):
        raise RuntimeError("network down")

    monkeypatch.setattr(ps, "geocode_place", boom)
    items = [{"name": "WC", "address": "Le Loi", "coordinates": None}]
    assert gs._fill_missing_coordinates(items, "Q1") == 0
    assert items[0]["coordinates"] is None
