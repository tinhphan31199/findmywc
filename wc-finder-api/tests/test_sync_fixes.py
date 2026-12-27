"""Regression tests cho các fix đồng bộ mobile/API (không cần mạng/Postgres thật)."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.api.routes import toilets as toilets_routes
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _disable_rate_limit():
    from app.core.rate_limit import limiter

    prev = limiter.enabled
    limiter.enabled = False
    try:
        yield
    finally:
        limiter.enabled = prev


def _all_filter_sql():
    from app.repositories import toilet_repository as repo
    return (
        repo.NEARBY_SQL,
        repo.NEARBY_SQL_WITH_TOTAL,
        repo.COUNT_NEARBY_SQL,
        repo.ITEMS_BY_IDS_SQL,
    )


def test_filter_sql_is_case_insensitive_for_gender_and_type():
    # OSM importer lưu gender chữ thường ("female"/"male"/"unisex"), admin/API
    # lưu chữ hoa -> mọi query nearby/count/items phải so sánh không phân biệt
    # hoa thường, nếu không filter sẽ trả rỗng.
    for stmt in _all_filter_sql():
        sql = str(stmt)
        assert "UPPER(gender) = UPPER(CAST(:gender AS TEXT))" in sql
        assert "UPPER(toilet_type) = UPPER(CAST(:toilet_type AS TEXT))" in sql


class FakeCreateDB:
    def __init__(self):
        self.added = []

    def get(self, model, tid):
        return None

    def execute(self, *a, **k):
        class R:
            def mappings(self):
                class M:
                    def first(self):
                        return {"latitude": 10.77, "longitude": 106.70}

                    def all(self):
                        return []

                return M()

            def scalars(self):
                class S:
                    def all(self):
                        return []

                    def first(self):
                        return None
                return S()

        return R()

    def add(self, obj):
        obj.id = uuid.uuid4()
        self.added.append(obj)

    def flush(self):
        pass

    def commit(self):
        pass

    def rollback(self):
        pass


def test_mobile_checkin_payload_fields_saved(monkeypatch, auth_override, db_override):
    auth_override()
    monkeypatch.setattr(toilets_routes, "search_nearby", lambda *a, **k: [])
    monkeypatch.setattr(toilets_routes, "invalidate_nearby_cache", lambda: 1)
    db = FakeCreateDB()
    db_override(db)
    payload = {
        "name": "WC Bến xe",
        "latitude": 10.77,
        "longitude": 106.70,
        "address": "Quận 1",
        "type": "TRANSPORT",
        "gender": "UNISEX",
        "is_free": True,
        "is_open_24h": True,
        "content": "Sạch, có nhân viên dọn",
        "source": "COMMUNITY",
        "features": {"wheelchair": True},
    }
    r = client.post("/api/v1/toilets", json=payload)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["content"] == "Sạch, có nhân viên dọn"
    assert body["source"] == "COMMUNITY"
    assert body["name"] == "WC Bến xe"
    saved = db.added[0]
    assert saved.toilet_type == "TRANSPORT"
    assert saved.gender == "UNISEX"
    assert saved.is_open_24h is True
    assert saved.source == "COMMUNITY"
    assert saved.wheelchair is True


class ToiletStub:
    def __init__(self, status="UNVERIFIED"):
        self.id = uuid.uuid4()
        self.rating = None
        self.review_count = 0
        self.cleanliness_score = None
        self.verification_status = status
        self.last_verified_at = None


class ToiletAwareDB:
    """Session SQLite thật cho bảng con; Toilet trả stub (PostGIS)."""

    def __init__(self, session, toilet):
        self.session = session
        self.toilet = toilet

    def get(self, model, ident):
        from app.models.toilet import Toilet
        if model is Toilet:
            return self.toilet if str(ident) == str(self.toilet.id) else None
        return self.session.get(model, ident)

    def execute(self, *a, **k):
        return self.session.execute(*a, **k)

    def __getattr__(self, name):
        return getattr(self.session, name)


def _sqlite_override(sqlite_session_factory, db_override, toilet, table):
    TestingSession = sqlite_session_factory([table])

    def override_db():
        s = TestingSession()
        try:
            yield ToiletAwareDB(s, toilet)
        finally:
            s.close()

    db_override(override_db)
    return TestingSession


def test_mobile_review_cleanliness_and_visited_at_saved(
    sqlite_session_factory, db_override, auth_override
):
    from sqlalchemy import select
    from app.models.review import Review

    toilet = ToiletStub()
    TestingSession = _sqlite_override(
        sqlite_session_factory, db_override, toilet, Review.__table__
    )
    auth_override(str(uuid.uuid4()))
    visited = datetime.now(timezone.utc) - timedelta(days=1)
    r = client.post(
        f"/api/v1/toilets/{toilet.id}/reviews",
        json={
            "rating": 4,
            "cleanliness": 5,
            "comment": "  Sạch sẽ  ",
            "visited_at": visited.isoformat(),
        },
    )
    assert r.status_code == 201, r.text
    db = TestingSession()
    row = db.execute(select(Review)).scalars().one()
    db.close()
    assert row.cleanliness == 5
    assert row.comment == "Sạch sẽ"
    assert row.visited_at is not None
    assert toilet.cleanliness_score == 5.0


def test_mobile_report_types_route_threshold_and_duplicate(
    sqlite_session_factory, db_override, auth_override
):
    from sqlalchemy import func, select
    from app.models.report import Report

    toilet = ToiletStub()
    TestingSession = _sqlite_override(
        sqlite_session_factory, db_override, toilet, Report.__table__
    )
    url = f"/api/v1/toilets/{toilet.id}/reports"
    auth_override(str(uuid.uuid4()))
    r1 = client.post(url, json={"type": "CLOSED", "comment": "Đóng rồi"})
    assert r1.status_code == 201, r1.text
    assert r1.json()["verification_status"] == "UNVERIFIED"
    # Cùng user gửi lại -> trả báo cáo cũ, không tạo trùng.
    r1b = client.post(url, json={"type": "DIRTY"})
    assert r1b.status_code == 201, r1b.text
    assert r1b.json()["id"] == r1.json()["id"]
    auth_override(str(uuid.uuid4()))
    r2 = client.post(url, json={"type": "NO_TOILET"})
    assert r2.status_code == 201, r2.text
    assert r2.json()["verification_status"] == "UNVERIFIED"
    auth_override(str(uuid.uuid4()))
    r3 = client.post(url, json={"type": "WRONG_LOCATION"})
    assert r3.status_code == 201, r3.text
    assert r3.json()["verification_status"] == "REPORTED"
    db = TestingSession()
    count = db.execute(select(func.count()).select_from(Report)).scalar_one()
    db.close()
    assert count == 3


def test_report_schema_accepts_all_mobile_options():
    from app.schemas.report import ReportCreate
    for t in (
        "CLOSED", "WRONG_LOCATION", "WRONG_INFORMATION", "NO_TOILET",
        "DIRTY", "NOT_ACCESSIBLE", "DUPLICATE", "OTHER",
    ):
        assert ReportCreate(type=t, comment="x").type == t
