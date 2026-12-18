import asyncio
from types import SimpleNamespace

import app.core.config as config_mod
import app.main as main_mod
from app.core.config import Settings


def _run_lifespan(monkeypatch, settings):
    calls = {"seed": 0, "elastic": 0}
    monkeypatch.setattr(main_mod, "_run_migrations", lambda: None)
    monkeypatch.setattr(config_mod, "validate_production_settings", lambda s: None)
    monkeypatch.setattr(config_mod, "get_settings", lambda: settings)

    import app.api.routes.uploads as uploads_mod
    import app.seeds.runner as seed_runner
    import app.services.elastic_service as elastic_mod

    monkeypatch.setattr(uploads_mod, "ensure_bucket", lambda: None)

    def fake_seed():
        calls["seed"] += 1
        return None

    def fake_elastic(wait_for=None):
        calls["elastic"] += 1

    monkeypatch.setattr(seed_runner, "start_sync_background", fake_seed)
    monkeypatch.setattr(elastic_mod, "start_sync_background", fake_elastic)

    async def go():
        async with main_mod.lifespan(main_mod.app):
            pass

    asyncio.run(go())
    return calls


def test_startup_sync_flags_default_false(monkeypatch):
    monkeypatch.delenv("SEED_SYNC_ON_STARTUP", raising=False)
    monkeypatch.delenv("ELASTICSEARCH_SYNC_ON_STARTUP", raising=False)
    s = Settings(_env_file=None)
    assert s.SEED_SYNC_ON_STARTUP is False
    assert s.ELASTICSEARCH_SYNC_ON_STARTUP is False


def test_lifespan_skips_startup_sync_with_defaults(monkeypatch):
    settings = SimpleNamespace(
        SEED_SYNC_ON_STARTUP=False,
        ELASTICSEARCH_URL="https://search.example",
        ELASTICSEARCH_SYNC_ON_STARTUP=False,
    )
    assert _run_lifespan(monkeypatch, settings) == {"seed": 0, "elastic": 0}


def test_lifespan_runs_startup_sync_when_explicitly_enabled(monkeypatch):
    settings = SimpleNamespace(
        SEED_SYNC_ON_STARTUP=True,
        ELASTICSEARCH_URL="https://search.example",
        ELASTICSEARCH_SYNC_ON_STARTUP=True,
    )
    assert _run_lifespan(monkeypatch, settings) == {"seed": 1, "elastic": 1}
