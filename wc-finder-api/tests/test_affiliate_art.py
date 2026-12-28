import threading
from types import SimpleNamespace

import pytest

import app.services.affiliate_art as art
from app.core.config import Settings


class FakeS3:
    def __init__(self, fail_keys=None):
        self.puts = []
        self.fail_keys = set(fail_keys or [])

    def put_object(self, **kwargs):
        if kwargs["Key"] in self.fail_keys:
            raise RuntimeError("upload failed")
        self.puts.append(kwargs)
        return {}


def test_bundled_affiliate_art_assets_are_valid_webp():
    assert len(art.AFFILIATE_ART_KEYS) == 5
    for key in art.AFFILIATE_ART_KEYS:
        path = art.AFFILIATE_ART_SOURCE_DIR / f"{key}.webp"
        assert path.is_file(), path
        data = path.read_bytes()
        assert data[:4] == b"RIFF"
        assert data[8:12] == b"WEBP"
        assert len(data) > 1000


def test_load_affiliate_art_payloads_rejects_missing_and_invalid_files(tmp_path):
    with pytest.raises(FileNotFoundError, match="AFFILIATE_HERO.webp"):
        art.load_affiliate_art_payloads(tmp_path)

    for key in art.AFFILIATE_ART_KEYS:
        (tmp_path / f"{key}.webp").write_bytes(b"not-a-webp")
    with pytest.raises(ValueError, match="AFFILIATE_HERO.webp"):
        art.load_affiliate_art_payloads(tmp_path)


def test_sync_affiliate_art_uploads_all_bundled_assets_to_configured_s3():
    fake = FakeS3()
    settings = SimpleNamespace(
        S3_ENDPOINT="https://s3.example.com",
        S3_BUCKET="wc-finder-prod",
    )

    uploaded = art.sync_affiliate_art(settings=settings, client=fake)

    assert uploaded == 5
    assert [put["Key"] for put in fake.puts] == [
        art.affiliate_art_object_key(key) for key in art.AFFILIATE_ART_KEYS
    ]
    for key, put in zip(art.AFFILIATE_ART_KEYS, fake.puts):
        assert put["Bucket"] == "wc-finder-prod"
        assert put["ContentType"] == "image/webp"
        assert put["CacheControl"] == art.AFFILIATE_ART_CACHE_CONTROL
        expected = (art.AFFILIATE_ART_SOURCE_DIR / f"{key}.webp").read_bytes()
        assert put["Body"] == expected


def test_sync_affiliate_art_uses_shared_s3_client_when_not_injected(monkeypatch):
    fake = FakeS3()
    import app.api.routes.uploads as uploads

    monkeypatch.setattr(uploads, "_s3", lambda: fake)
    settings = SimpleNamespace(
        S3_ENDPOINT="https://s3.example.com",
        S3_BUCKET="wc-finder-prod",
    )

    assert art.sync_affiliate_art(settings=settings) == 5
    assert len(fake.puts) == 5


def test_sync_affiliate_art_skips_when_s3_not_configured():
    fake = FakeS3()
    for settings in (
        SimpleNamespace(S3_ENDPOINT=None, S3_BUCKET="wc-finder"),
        SimpleNamespace(S3_ENDPOINT="", S3_BUCKET="wc-finder"),
        SimpleNamespace(S3_ENDPOINT="https://s3.example.com", S3_BUCKET=""),
    ):
        assert art.sync_affiliate_art(settings=settings, client=fake) == 0
    assert fake.puts == []


def test_sync_affiliate_art_is_fail_soft_when_upload_fails():
    failed_key = art.affiliate_art_object_key("AFFILIATE_COLLECTION_TRAVEL")
    fake = FakeS3(fail_keys={failed_key})
    settings = SimpleNamespace(
        S3_ENDPOINT="https://s3.example.com",
        S3_BUCKET="wc-finder-prod",
    )

    assert art.sync_affiliate_art(settings=settings, client=fake) == 4
    assert len(fake.puts) == 4
    assert failed_key not in {put["Key"] for put in fake.puts}


def test_sync_affiliate_art_is_fail_soft_when_client_creation_fails(monkeypatch):
    import app.api.routes.uploads as uploads

    def broken_client():
        raise RuntimeError("no s3 client")

    monkeypatch.setattr(uploads, "_s3", broken_client)
    settings = SimpleNamespace(
        S3_ENDPOINT="https://s3.example.com",
        S3_BUCKET="wc-finder-prod",
    )

    assert art.sync_affiliate_art(settings=settings) == 0


def test_sync_affiliate_art_is_fail_soft_when_source_assets_missing(tmp_path):
    fake = FakeS3()
    settings = SimpleNamespace(
        S3_ENDPOINT="https://s3.example.com",
        S3_BUCKET="wc-finder-prod",
    )

    assert art.sync_affiliate_art(
        settings=settings, client=fake, source_dir=tmp_path
    ) == 0
    assert fake.puts == []


def test_start_sync_background_runs_sync_in_daemon_thread(monkeypatch):
    done = threading.Event()
    calls = []

    def fake_sync():
        calls.append("sync")
        done.set()
        return 5

    monkeypatch.setattr(art, "sync_affiliate_art", fake_sync)

    thread = art.start_sync_background()

    assert thread.daemon is True
    assert thread.name == "affiliate-art-sync"
    assert done.wait(2)
    thread.join(2)
    assert calls == ["sync"]


def test_affiliate_art_sync_enabled_by_default(monkeypatch):
    monkeypatch.delenv("AFFILIATE_ART_SYNC_ON_STARTUP", raising=False)
    settings = Settings(_env_file=None)
    assert settings.AFFILIATE_ART_SYNC_ON_STARTUP is True
