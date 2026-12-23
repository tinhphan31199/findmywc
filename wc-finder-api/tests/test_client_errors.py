"""POST /api/v1/client-errors: guest allowed, 202, size limits, 1 dòng log ERROR."""
import logging

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

URL = "/api/v1/client-errors"


def test_client_error_happy_path_logs_one_error_line(caplog):
    payload = {
        "kind": "TypeError",
        "message": "Cannot read properties of undefined",
        "stack": ("Error: boom\n" + "frame\n" * 600),
        "platform": "android",
        "app_version": "1.2.3",
        "context": {"screen": "ToiletDetail", "toilet_id": "abc"},
    }
    with caplog.at_level(logging.ERROR, logger="wc-finder.api"):
        r = client.post(URL, json=payload)
    assert r.status_code == 202, r.text
    assert r.json() == {"ok": True}
    records = [rec for rec in caplog.records if "client_error" in rec.getMessage()]
    assert len(records) == 1
    rec = records[0]
    assert rec.levelno == logging.ERROR
    assert rec.name == "wc-finder.api"
    line = rec.getMessage()
    assert "\n" not in line
    assert "kind=TypeError" in line
    assert "platform=android" in line
    assert "app_version=1.2.3" in line
    assert "Cannot read properties of undefined" in line
    # Stack bị cắt ngắn (4000 -> 1000 ký tự) trước khi log.
    assert "frame" in line
    assert line.count("frame") < 400


def test_client_error_minimal_payload_defaults(caplog):
    with caplog.at_level(logging.ERROR, logger="wc-finder.api"):
        r = client.post(URL, json={"message": "lỗi ngắn"})
    assert r.status_code == 202
    assert r.json() == {"ok": True}
    assert any("kind=unknown" in rec.getMessage() for rec in caplog.records)


def test_client_error_validation_limits():
    # message bắt buộc, tối đa 500
    assert client.post(URL, json={}).status_code == 422
    assert client.post(URL, json={"message": ""}).status_code == 422
    assert client.post(URL, json={"message": "x" * 501}).status_code == 422
    assert client.post(URL, json={"message": "x" * 500}).status_code == 202
    # stack tối đa 4000
    assert client.post(URL, json={"message": "m", "stack": "s" * 4001}).status_code == 422
    # platform / app_version tối đa 40
    assert client.post(URL, json={"message": "m", "platform": "p" * 41}).status_code == 422
    assert client.post(URL, json={"message": "m", "app_version": "v" * 41}).status_code == 422
    # kind tối đa 80
    assert client.post(URL, json={"kind": "k" * 81, "message": "m"}).status_code == 422
    # context: tối đa 10 khóa và không phải blob lớn
    many = {f"k{i}": i for i in range(11)}
    assert client.post(URL, json={"message": "m", "context": many}).status_code == 422
    big = {"blob": "z" * 1001}
    assert client.post(URL, json={"message": "m", "context": big}).status_code == 422
    ok_ctx = {"screen": "Home", "code": 42}
    assert client.post(URL, json={"message": "m", "context": ok_ctx}).status_code == 202
