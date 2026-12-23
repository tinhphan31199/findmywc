from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)


def test_create_does_not_require_auth():
    # API thêm toilet công khai: request thiếu dữ liệu bắt buộc phải bị
    # validation 422 (chạy tới handler) chứ không phải 401/403.
    r = client.post("/api/v1/toilets", json={"name": "x"})
    assert r.status_code == 422, r.text
