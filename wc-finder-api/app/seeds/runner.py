"""Startup sync runner: idempotent, fail-soft, chạy nền.

- Khi SEED_SYNC_ON_STARTUP=true: chỉ chạy job đồng bộ mới nhất
  `fuel_retail_import.sync_fuel_retail_json` (bộ data cây xăng + cửa hàng
  tiện lợi: toilet, ảnh, đánh giá, thảo luận, ảnh thảo luận).
- Các worker cũ (wcway_import, google_maps_import, province_sync, osm_import)
  đã tắt khỏi startup; vẫn chạy tay qua CLI nếu cần.

Chạy trong daemon thread nên app start không bị block. Dưới pytest:
không start thread (tránh network/DB).
"""
import logging
import threading

log = logging.getLogger("wc-finder.seed")


def _under_pytest() -> bool:
    import sys
    return "pytest" in sys.modules


def run_sync_workers() -> dict:
    """Chạy job đồng bộ mới nhất (fuel_retail_import). Fail-soft."""
    stats: dict = {}
    try:
        from app.workers.fuel_retail_import import sync_fuel_retail_json
        log.info("sync: fuel_retail_import starting (seed file)")
        stats["fuel_retail_import"] = sync_fuel_retail_json()
        log.info("sync: fuel_retail_import done: %s", stats["fuel_retail_import"])
    except Exception as e:
        log.warning("sync: fuel_retail_import failed (fail-soft): %s", e)
        stats["fuel_retail_import"] = {"error": str(e)}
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
