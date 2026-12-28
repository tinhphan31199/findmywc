"""API thêm parking và bảng lưu parking (SQLite in-memory thật)."""
import uuid
from datetime import datetime

import pytest
from sqlalchemy import select

from app.models.parking import Parking


@pytest.fixture
def parking_session(sqlite_session_factory, db_override, monkeypatch):
    from app.core import security as security_mod

    TestingSession = sqlite_session_factory([Parking.__table__])

    def override_db():
        session = TestingSession()
        try:
            yield session
        finally:
            session.close()

    db_override(override_db)
    monkeypatch.setattr(security_mod, "token_revoked_at", lambda uid: None)
    return TestingSession


def _all_parkings(Session):
    session = Session()
    try:
        return session.execute(select(Parking)).scalars().all()
    finally:
        session.close()


FULL_CREATE = {
    "name": "  Bãi đỗ Chợ Bến Thành  ",
    "address": "  Lê Lợi, Quận 1  ",
    "latitude": 10.7725,
    "longitude": 106.698,
    "kind": "car",
    "fee": True,
    "covered": False,
    "capacity": 120,
    "source": "OSM",
    "source_id": "way/123456",
    "status": "ACTIVE",
    "created_by": "  partner-x  ",
}


def test_create_no_auth_full_payload(parking_session, client):
    r = client.post("/api/v1/parkings", json=FULL_CREATE)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["ok"] is True
    pid = uuid.UUID(b["id"])
    assert b["name"] == "Bãi đỗ Chợ Bến Thành"
    assert b["address"] == "Lê Lợi, Quận 1"
    assert b["latitude"] == 10.7725 and b["longitude"] == 106.698
    assert b["kind"] == "car"
    assert b["fee"] is True and b["covered"] is False
    assert b["capacity"] == 120
    assert b["source"] == "OSM" and b["source_id"] == "way/123456"
    assert b["status"] == "ACTIVE" and b["created_by"] == "partner-x"
    created = datetime.fromisoformat(b["created_at"])
    updated = datetime.fromisoformat(b["updated_at"])
    assert created.tzinfo is not None and updated >= created

    rows = _all_parkings(parking_session)
    assert len(rows) == 1
    p = rows[0]
    assert p.id == pid
    assert p.name == "Bãi đỗ Chợ Bến Thành"
    assert p.address == "Lê Lợi, Quận 1"
    assert p.latitude == 10.7725 and p.longitude == 106.698
    assert p.kind == "car"
    assert p.fee is True and p.covered is False and p.capacity == 120
    assert p.source == "OSM" and p.source_id == "way/123456"
    assert p.status == "ACTIVE" and p.created_by == "partner-x"


def test_create_minimal_payload_defaults_and_trim(parking_session, client):
    r = client.post("/api/v1/parkings", json={
        "name": "  Bãi Tự Do  ",
        "latitude": 10.7,
        "longitude": 106.7,
        "address": "   ",
        "source": "  ",
        "source_id": "  ",
        "created_by": "  ",
    })
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["name"] == "Bãi Tự Do"
    assert b["address"] is None
    assert b["kind"] == "mixed"
    assert b["fee"] is None and b["covered"] is None and b["capacity"] is None
    assert b["source"] == "COMMUNITY" and b["source_id"] is None
    assert b["status"] == "ACTIVE" and b["created_by"] == "api"
    p = _all_parkings(parking_session)[0]
    assert p.name == "Bãi Tự Do"
    assert p.kind == "mixed" and p.source == "COMMUNITY" and p.status == "ACTIVE"


def test_create_slash_alias(parking_session, client):
    r = client.post("/api/v1/parkings/", json={
        "name": "Bãi Có Slash", "latitude": 10.7, "longitude": 106.7,
    })
    assert r.status_code == 201, r.text
    assert len(_all_parkings(parking_session)) == 1


def test_create_with_bearer_and_created_by_precedence(parking_session, client):
    from app.core.security import create_access_token

    uid = str(uuid.uuid4())
    headers = {"Authorization": f"Bearer {create_access_token(uid)}"}
    r = client.post("/api/v1/parkings", json={
        "name": "Bãi A", "latitude": 10.7, "longitude": 106.7,
    }, headers=headers)
    assert r.status_code == 201, r.text
    assert r.json()["created_by"] == uid

    r2 = client.post("/api/v1/parkings", json={
        "name": "Bãi B", "latitude": 10.8, "longitude": 106.8,
        "created_by": "partner",
    }, headers=headers)
    assert r2.status_code == 201, r2.text
    assert r2.json()["created_by"] == "partner"

    r3 = client.post("/api/v1/parkings", json={
        "name": "Bãi C", "latitude": 10.9, "longitude": 106.9,
    }, headers={"Authorization": "Bearer not-a-token"})
    assert r3.status_code == 201, r3.text
    assert r3.json()["created_by"] == "api"


def test_create_has_no_rate_limit(parking_session, client):
    for i in range(15):
        r = client.post("/api/v1/parkings", json={
            "name": f"Bãi {i}", "latitude": 10.7, "longitude": 106.7,
        })
        assert r.status_code == 201, f"request {i + 1}: {r.status_code} {r.text}"
    assert len(_all_parkings(parking_session)) == 15


@pytest.mark.parametrize("payload", [
    {"latitude": 10.7, "longitude": 106.7},
    {"name": "   ", "latitude": 10.7, "longitude": 106.7},
    {"name": "x" * 256, "latitude": 10.7, "longitude": 106.7},
    {"name": "Bãi", "longitude": 106.7},
    {"name": "Bãi", "latitude": 10.7},
    {"name": "Bãi", "latitude": 91, "longitude": 106.7},
    {"name": "Bãi", "latitude": -91, "longitude": 106.7},
    {"name": "Bãi", "latitude": 10.7, "longitude": 181},
    {"name": "Bãi", "latitude": 10.7, "longitude": -181},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "kind": "truck"},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "capacity": 0},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "capacity": 100001},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "status": "DELETED"},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "unknown": 1},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "address": "x" * 2001},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "source": "x" * 51},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "source_id": "x" * 256},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "created_by": "x" * 256},
    {"name": "Bãi", "latitude": 10.7, "longitude": 106.7, "fee": "maybe"},
])
def test_create_validation_errors(parking_session, client, payload):
    r = client.post("/api/v1/parkings", json=payload)
    assert r.status_code == 422, r.text
    assert _all_parkings(parking_session) == []


def test_parking_model_columns_and_index():
    table = Parking.__table__
    cols = {c.name: c for c in table.columns}
    assert {
        "id", "name", "address", "latitude", "longitude", "kind", "fee",
        "covered", "capacity", "source", "source_id", "status", "created_by",
        "created_at", "updated_at",
    } <= set(cols)
    assert cols["name"].nullable is False
    assert cols["latitude"].nullable is False
    assert cols["longitude"].nullable is False
    assert cols["kind"].nullable is False
    assert cols["source"].nullable is False
    assert cols["status"].nullable is False
    assert any(idx.name == "idx_parkings_location" for idx in table.indexes)
