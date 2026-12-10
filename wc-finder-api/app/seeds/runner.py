"""Startup sync runner: idempotent, fail-soft, chạy nền.

- Sync workers (khi SEED_SYNC_ON_STARTUP=true):
    - province_sync.run_all  — upsert tỉnh/thành + phường/xã (open-api.vn)
    - osm_import.run         — import WC từ Overpass (dedup 30m)

Chạy trong daemon thread nên app start không bị block. Dưới pytest:
không start thread (tránh network).
"""
import logging
import threading

log = logging.getLogger("wc-finder.seed")


def _under_pytest() -> bool:
    import sys
    return "pytest" in sys.modules


def run_sync_workers() -> dict:
    """Chạy worker sync như CLI: province_sync + osm_import. Fail-soft."""
    from app.core.config import get_settings

    stats: dict = {}
    try:
        from app.workers.province_sync import run_all
        log.info("sync: province_sync starting (geocode off)")
        stats["province_sync"] = run_all(geocode=False, geocode_wards=False)
        log.info("sync: province_sync done: %s", stats["province_sync"])
    except Exception as e:
        log.warning("sync: province_sync failed (fail-soft): %s", e)
        stats["province_sync"] = {"error": str(e)}
    try:
        from app.workers.osm_import import run as osm_run, DEFAULT_BBOX
        bbox = (get_settings().SEED_OSM_BBOX or "").strip() or DEFAULT_BBOX
        log.info("sync: osm_import starting bbox=%s", bbox)
        stats["osm_import"] = osm_run(bbox)
        log.info("sync: osm_import done: %s", stats["osm_import"])
    except Exception as e:
        log.warning("sync: osm_import failed (fail-soft): %s", e)
        stats["osm_import"] = {"error": str(e)}
    return stats


def run_sync() -> dict:
    """Chạy sync workers. Fail-soft: never raise."""
    stats = {"sync": run_sync_workers()}
    log.info("sync done: %s", stats)
    return stats


def start_sync_background() -> threading.Thread | None:
    """Start sync trong daemon thread. Không block app startup.
    Trả về Thread (main.py đợi xong rồi mới sync Elasticsearch)."""
    if _under_pytest():
        return None

    def _bg() -> None:
        try:
            run_sync()
        except Exception:
            log.exception("startup sync failed (fail-soft)")

    t = threading.Thread(target=_bg, daemon=True, name="startup-sync")
    t.start()
    log.info("sync: background job started")
    return t
