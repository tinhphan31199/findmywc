from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def _no_redis(monkeypatch):
    import app.api.routes.health as health_mod
    from app.core import config

    st = config.Settings(_env_file=None)
    st.REDIS_URL = ""
    monkeypatch.setattr(health_mod, "get_settings", lambda: st)


def test_health_ready_ok_without_redis(monkeypatch, sqlite_session_factory, db_override):
    _no_redis(monkeypatch)
    TestingSession = sqlite_session_factory([])

    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    db_override(override_db)
    r = client.get("/health/ready")
    assert r.status_code == 200, r.text
    assert r.json() == {"status": "ok", "checks": {"database": "ok"}}


def test_health_ready_db_failure_503(monkeypatch, db_override):
    _no_redis(monkeypatch)

    class BrokenDB:
        def execute(self, *a, **k):
            raise RuntimeError("db down")

    db_override(BrokenDB())
    r = client.get("/health/ready")
    assert r.status_code == 503
    assert "detail" in r.json()


def test_health_ready_redis_degraded_still_ok(monkeypatch, sqlite_session_factory, db_override):
    import app.api.routes.health as health_mod
    from app.core import config

    st = config.Settings(_env_file=None)
    st.REDIS_URL = "redis://cache.internal:6379/0"
    monkeypatch.setattr(health_mod, "get_settings", lambda: st)
    monkeypatch.setattr(health_mod, "_redis_ping",
                        lambda: (_ for _ in ()).throw(RuntimeError("redis down")))
    TestingSession = sqlite_session_factory([])

    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    db_override(override_db)
    r = client.get("/health/ready")
    assert r.status_code == 200, r.text
    assert r.json() == {"status": "ok", "checks": {"database": "ok", "redis": "degraded"}}


def test_health_ready_redis_ok(monkeypatch, sqlite_session_factory, db_override):
    import app.api.routes.health as health_mod
    from app.core import config

    st = config.Settings(_env_file=None)
    st.REDIS_URL = "redis://cache.internal:6379/0"
    monkeypatch.setattr(health_mod, "get_settings", lambda: st)
    monkeypatch.setattr(health_mod, "_redis_ping", lambda: None)
    TestingSession = sqlite_session_factory([])

    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    db_override(override_db)
    r = client.get("/health/ready")
    assert r.status_code == 200, r.text
    assert r.json() == {"status": "ok", "checks": {"database": "ok", "redis": "ok"}}
