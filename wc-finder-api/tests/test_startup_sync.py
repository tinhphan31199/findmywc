import asyncio
import sys
import types
from types import SimpleNamespace

import app.core.config as config_mod
import app.main as main_mod
from app.core.config import Settings


def _run_lifespan(monkeypatch, settings):
    calls = {"seed": 0, "elastic": 0, "art": 0}
    monkeypatch.setattr(main_mod, "_run_migrations", lambda: None)
    monkeypatch.setattr(config_mod, "validate_production_settings", lambda s: None)
    monkeypatch.setattr(config_mod, "get_settings", lambda: settings)

    import app.api.routes.uploads as uploads_mod
    import app.services.affiliate_art as art_mod
    import app.services.elastic_service as elastic_mod

    monkeypatch.setattr(uploads_mod, "ensure_bucket", lambda: None)

    fake_seed_runner = types.ModuleType("app.seeds.runner")

    def fake_seed():
        calls["seed"] += 1
        return None

    fake_seed_runner.start_sync_background = fake_seed
    monkeypatch.setitem(sys.modules, "app.seeds.runner", fake_seed_runner)

    def fake_elastic(wait_for=None):
        calls["elastic"] += 1

    monkeypatch.setattr(elastic_mod, "start_sync_background", fake_elastic)

    def fake_art():
        calls["art"] += 1

    monkeypatch.setattr(art_mod, "start_sync_background", fake_art)

    async def go():
        async with main_mod.lifespan(main_mod.app):
            pass

    asyncio.run(go())
    return calls


def test_legacy_seed_sync_env_is_ignored(monkeypatch):
    monkeypatch.setenv("SEED_SYNC_ON_STARTUP", "true")
    s = Settings(_env_file=None)
    assert not hasattr(s, "SEED_SYNC_ON_STARTUP")


def test_lifespan_never_runs_seed_sync_even_with_legacy_flag(monkeypatch):
    settings = SimpleNamespace(
        SEED_SYNC_ON_STARTUP=True,
        ELASTICSEARCH_URL="https://search.example",
        ELASTICSEARCH_SYNC_ON_STARTUP=False,
        AFFILIATE_ART_SYNC_ON_STARTUP=False,
    )
    assert _run_lifespan(monkeypatch, settings) == {
        "seed": 0,
        "elastic": 0,
        "art": 0,
    }


def test_lifespan_runs_elastic_sync_only_when_explicitly_enabled(monkeypatch):
    settings = SimpleNamespace(
        SEED_SYNC_ON_STARTUP=True,
        ELASTICSEARCH_URL="https://search.example",
        ELASTICSEARCH_SYNC_ON_STARTUP=True,
        AFFILIATE_ART_SYNC_ON_STARTUP=False,
    )
    assert _run_lifespan(monkeypatch, settings) == {
        "seed": 0,
        "elastic": 1,
        "art": 0,
    }


def test_lifespan_runs_affiliate_art_sync_when_enabled(monkeypatch):
    settings = SimpleNamespace(
        SEED_SYNC_ON_STARTUP=True,
        ELASTICSEARCH_URL="https://search.example",
        ELASTICSEARCH_SYNC_ON_STARTUP=False,
        AFFILIATE_ART_SYNC_ON_STARTUP=True,
    )
    assert _run_lifespan(monkeypatch, settings) == {
        "seed": 0,
        "elastic": 0,
        "art": 1,
    }
