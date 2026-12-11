"""Startup sync runner: idempotent, fail-soft, chạy nền.

- Sync workers (khi SEED_SYNC_ON_STARTUP=true):
    - wcway_import.sync_all_seed_files — import WC từ các file JSON dump
      wcway trong app/seeds (local, nhanh; dedup 30m)
    - google_maps_import         — enrich rating/review/ảnh từ file crawl
      Google Maps trong app/seeds (khớp toilet sẵn có; idempotent)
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
    # File local + idempotent (dedup 30m): chạy trước để data có ngay,
    # không phụ thuộc các bước gọi mạng phía dưới.
    try:
        from app.workers.wcway_import import sync_all_seed_files
        log.info("sync: wcway_import starting (seed files)")
        stats["wcway_import"] = sync_all_seed_files()
        log.info("sync: wcway_import done: %s", stats["wcway_import"])
    except Exception as e:
        log.warning("sync: wcway_import failed (fail-soft): %s", e)
        stats["wcway_import"] = {"error": str(e)}
    try:
        # Enrich rating/bình luận/ảnh từ file crawl Google Maps (local,
        # idempotent: khớp toilet sẵn có theo source_id hoặc <=30m).
        from app.workers.google_maps_import import sync_google_maps_json
        log.info("sync: google_maps_import starting (seed file)")
        stats["google_maps_import"] = sync_google_maps_json()
        log.info("sync: google_maps_import done: %s", stats["google_maps_import"])
    except Exception as e:
        log.warning("sync: google_maps_import failed (fail-soft): %s", e)
        stats["google_maps_import"] = {"error": str(e)}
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
        # Bbox cấp quốc gia (vd toàn VN ~15°x8°) không mirror Overpass công
        # cộng nào đáp nổi: mọi lượt trả 502/timeout/non-JSON -> 0 dữ liệu
        # (xem log 2026-12-10). Bỏ qua kèm cảnh báo rõ thay vì đốt retry
        # mỗi lần app start.
        try:
            s, w, n, e = (float(x) for x in bbox.split(","))
            too_big = (n - s) > 3 or (e - w) > 3
        except (ValueError, TypeError):
            too_big = False
        if too_big:
            # Bbox quốc gia không mirror Overpass công cộng nào đáp nổi
            # (502/timeout -> 0 dữ liệu, xem log 2026-12-10). Thay vì bỏ
            # qua: sync lần lượt bbox từng tỉnh/thành (34 đơn vị hiện
            # hành), tuần tự + nghỉ giữa lượt; lọc bằng SEED_OSM_PROVINCES.
            from app.workers.osm_import import run_provinces
            names = (get_settings().SEED_OSM_PROVINCES or "").strip() or None
            log.info("sync: osm_import → từng tỉnh (bbox %r quá lớn cho 1 query)", bbox)
            stats["osm_import"] = run_provinces(names=names)
            log.info("sync: osm_import provinces done: %s", stats["osm_import"])
            # Vòng lặp tỉnh chạy lâu hơn mốc chờ 5' của ES background sync
            # -> index bù một lần khi xong để search thấy dữ liệu mới ngay.
            try:
                from app.services.elastic_service import (
                    enabled as es_enabled, sync_all as es_sync_all)
                if es_enabled():
                    log.info("sync: elastic re-sync sau osm provinces")
                    es_sync_all()
                    log.info("sync: elastic re-sync done")
            except Exception as e:
                log.warning("sync: elastic re-sync failed (fail-soft): %s", e)
        else:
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
