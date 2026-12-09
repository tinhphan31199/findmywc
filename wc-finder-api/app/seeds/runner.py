"""Startup seed + sync runner: idempotent, fail-soft, chạy nền.

- Sample toilets: insert khi chưa có source=SEED.
- Sync workers (khi SEED_SYNC_ON_STARTUP=true):
    - province_sync.run_all  — upsert tỉnh/thành + phường/xã (open-api.vn)
    - osm_import.run         — import WC từ Overpass (dedup 30m)

Tất cả chạy trong daemon thread nên app start không bị block (sync mất
vài chục giây do network). Dưới pytest: không start thread (tránh network
nhân trong lúc chạy test).
"""
import logging
import threading
from datetime import datetime, timezone

log = logging.getLogger("wc-finder.seed")


def _under_pytest() -> bool:
    import sys
    return "pytest" in sys.modules


def _seed_toilets_exist(db) -> bool:
    from sqlalchemy import select, func
    from app.models.toilet import Toilet

    count = db.execute(
        select(func.count()).select_from(Toilet).where(Toilet.source == "SEED")
    ).scalar()
    return bool(count)


def seed_sample_toilets(db) -> dict:
    """Insert sample toilets if none with source=SEED."""
    if _seed_toilets_exist(db):
        return {"skipped": True, "reason": "already seeded"}
    from sqlalchemy import func
    from app.models.toilet import Toilet
    from app.seeds.sample_toilets import SAMPLE_TOILETS

    now = datetime.now(timezone.utc)
    created = 0
    for rec in SAMPLE_TOILETS:
        data = dict(rec)
        lat = data.pop("latitude")
        lng = data.pop("longitude")
        t = Toilet(
            **data,
            location=func.ST_GeogFromText(f"POINT({lng} {lat})"),
            created_at=now,
            updated_at=now,
            last_verified_at=now if data.get("verification_status") == "VERIFIED" else None,
        )
        db.add(t)
        created += 1
    db.commit()
    log.info("seed: inserted %s sample toilets", created)
    return {"created": created}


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


def run_seed(sync: bool = True) -> dict:
    """Seed sample + (optional) sync workers. Fail-soft: never raise."""
    from app.core.config import get_settings

    if sync is True:
        sync = get_settings().SEED_SYNC_ON_STARTUP
    stats: dict = {"toilets": None, "sync": None}
    try:
        from app.core.database import SessionLocal
        db = SessionLocal()
    except Exception as e:
        log.warning("seed: DB unreachable, skip sample seed (fail-soft): %s", e)
        db = None
    if db is not None:
        try:
            stats["toilets"] = seed_sample_toilets(db)
        except Exception as e:
            try:
                db.rollback()
            except Exception:
                pass
            log.warning("seed: sample toilets failed (fail-soft): %s", e)
            stats["toilets"] = {"error": str(e)}
        finally:
            try:
                db.close()
            except Exception:
                pass
    if sync:
        stats["sync"] = run_sync_workers()
    log.info("seed done: %s", stats)
    return stats


def start_seed_background() -> threading.Thread | None:
    """Start seed + sync trong daemon thread. Không block app startup.
    Trả về Thread (main.py đợi xong rồi mới sync Elasticsearch)."""
    if _under_pytest():
        return None

    def _bg() -> None:
        try:
            run_seed()
        except Exception:
            log.exception("startup seed/sync failed (fail-soft)")

    t = threading.Thread(target=_bg, daemon=True, name="startup-seed")
    t.start()
    log.info("seed: background job started (sample + sync workers)")
    return t
