"""OpenSearch fail-soft: ES chết (DNS/connect lỗi) không làm hỏng API, có
cooldown để không retry/spam log mỗi request; search tự fallback SQL."""
import logging

import pytest

from app.services import elastic_service


@pytest.fixture(autouse=True)
def _reset_elastic_state(monkeypatch):
    monkeypatch.setattr(elastic_service, "_down_until", 0.0)
    monkeypatch.setattr(elastic_service, "_ensured", False)


def test_opensearch_logger_tracebacks_suppressed():
    assert logging.getLogger("opensearch").level >= logging.ERROR


def test_disabled_is_noop(monkeypatch):
    monkeypatch.setattr(elastic_service, "enabled", lambda: False)

    def fail():
        raise AssertionError("không được gọi client khi ES tắt")

    monkeypatch.setattr(elastic_service, "_client", fail)
    assert elastic_service.search_ids("wc", 1.0, 2.0, 10, 0) is None
    elastic_service.index_doc({"id": "1"})
    elastic_service.delete_doc("1")
    elastic_service.reindex_toilet("1")
    assert elastic_service.sync_all() == {"skipped": "ELASTICSEARCH_URL not set"}
    assert elastic_service._is_down() is False


def test_connection_error_enters_cooldown_and_skips_retry(monkeypatch):
    calls = {"client": 0}

    def boom():
        calls["client"] += 1
        raise ConnectionError("Failed to resolve host")

    monkeypatch.setattr(elastic_service, "enabled", lambda: True)
    monkeypatch.setattr(elastic_service, "_client", boom)
    # search lỗi -> None để caller fallback SQL, đồng thời bật cooldown
    assert elastic_service.search_ids("wc", 10.0, 106.0, 10, 0) is None
    assert elastic_service._is_down() is True
    # trong cooldown: không thử client lại cho mọi thao tác ghi/đọc
    elastic_service.index_doc({"id": "1"})
    elastic_service.delete_doc("1")
    elastic_service.reindex_toilet("1")
    assert elastic_service.search_ids("wc", 10.0, 106.0, 10, 0) is None
    assert calls["client"] == 1


def test_index_doc_recovers_after_cooldown(monkeypatch):
    calls = {"client": 0, "indexed": []}

    class FakeIndices:
        def exists(self, index):
            return True

    class FakeClient:
        indices = FakeIndices()

        def index(self, **kw):
            calls["indexed"].append(kw)

    def get_client():
        calls["client"] += 1
        if calls["client"] == 1:
            raise ConnectionError("DNS fail")
        return FakeClient()

    monkeypatch.setattr(elastic_service, "enabled", lambda: True)
    monkeypatch.setattr(elastic_service, "_client", get_client)
    elastic_service.index_doc({"id": "a", "name": "WC"})
    assert calls["indexed"] == []
    assert elastic_service._is_down() is True
    # hết cooldown (mô phỏng) -> thử lại và index được
    monkeypatch.setattr(elastic_service, "_down_until", 0.0)
    elastic_service.index_doc({"id": "a", "name": "WC"})
    assert len(calls["indexed"]) == 1
    assert calls["indexed"][0]["id"] == "a"
    assert elastic_service._is_down() is False


def test_delete_doc_failure_does_not_raise(monkeypatch):
    def boom():
        raise ConnectionError("DNS fail")

    monkeypatch.setattr(elastic_service, "enabled", lambda: True)
    monkeypatch.setattr(elastic_service, "_client", boom)
    elastic_service.delete_doc("some-id")  # không raise
    assert elastic_service._is_down() is True


def test_sync_all_forces_retry_even_when_down(monkeypatch):
    monkeypatch.setattr(elastic_service, "enabled", lambda: True)
    monkeypatch.setattr(elastic_service, "_down_until", 9e18)
    calls = {"n": 0}

    def boom():
        calls["n"] += 1
        raise ConnectionError("DNS fail")

    monkeypatch.setattr(elastic_service, "_client", boom)
    out = elastic_service.sync_all()
    assert calls["n"] == 1
    assert "error" in out
    assert elastic_service._is_down() is True
