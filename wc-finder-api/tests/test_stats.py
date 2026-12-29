"""API tổng quan công khai: tổng số WC đang hiển thị trên toàn hệ thống."""
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


@pytest.fixture(autouse=True)
def _rate_limit_off():
    from app.core.rate_limit import limiter

    prev = limiter.enabled
    limiter.enabled = False
    try:
        yield
    finally:
        limiter.enabled = prev


def _env(db_override):
    # Bảng toilets thật dùng PostGIS Geography nên không create_all trên
    # SQLite được; tạo bảng tối giản đủ cho câu COUNT + WHERE status.
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with engine.begin() as conn:
        conn.execute(text(
            "CREATE TABLE toilets (id VARCHAR(36) PRIMARY KEY, status VARCHAR(30))"
        ))
    Session = sessionmaker(bind=engine, autoflush=False)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    db_override(override_db)
    return engine


def _insert(engine, rows):
    with engine.begin() as conn:
        for row_id, status in rows:
            conn.execute(
                text("INSERT INTO toilets (id, status) VALUES (:id, :status)"),
                {"id": row_id, "status": status},
            )


def test_overview_empty_database_returns_zero(client, db_override):
    _env(db_override)

    res = client.get("/api/v1/stats/overview")

    assert res.status_code == 200
    assert res.json() == {"total_toilets": 0}


def test_overview_counts_only_visible_active_toilets(client, db_override):
    engine = _env(db_override)
    _insert(engine, [
        ("1", "ACTIVE"),
        ("2", None),
        ("3", "HIDDEN"),
        ("4", "INACTIVE"),
        ("5", "ACTIVE"),
    ])

    res = client.get("/api/v1/stats/overview")

    assert res.status_code == 200
    assert res.json() == {"total_toilets": 3}


def test_overview_is_public_without_authorization(client, db_override):
    engine = _env(db_override)
    _insert(engine, [("1", "ACTIVE")])

    res = client.get("/api/v1/stats/overview", headers={"Authorization": ""})

    assert res.status_code == 200
    assert res.json()["total_toilets"] == 1
