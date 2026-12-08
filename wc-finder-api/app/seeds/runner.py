"""Startup seed runner: idempotent, fail-soft.

- Provinces/wards: first boot only (when provinces table empty) via province_sync.
- Sample toilets: first boot only (when no SEED toilets) from sample_toilets.
"""
import logging
from datetime import datetime, timezone

log = logging.getLogger("wc-finder.seed")


def _provinces_empty(db) -> bool:
    from sqlalchemy import select, func
    from app.models.province import Province

    count = db.execute(select(func.count()).select_from(Province)).scalar()
    return not count


def _seed_toilets_exist(db) -> bool:
    from sqlalchemy import select, func
    from app.models.toilet import Toilet

    count = db.execute(
        select(func.count()).select_from(Toilet).where(Toilet.source == "SEED")
    ).scalar()
    return bool(count)


def seed_provinces(db) -> dict:
    """Sync provinces/wards if table empty. No geocode (fast, no Nominatim)."""
    if not _provinces_empty(db):
        return {"skipped": True, "reason": "already seeded"}
    from app.workers.province_sync import run_all

    log.info("seed: provinces empty -> syncing from open-api.vn")
    return run_all(geocode=False, geocode_wards=False)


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


def run_seed() -> dict:
    """Run all seed steps. Fail-soft: never raise to crash startup."""
    from app.core.database import SessionLocal

    stats: dict = {"provinces": None, "toilets": None}
    try:
        db = SessionLocal()
    except Exception as e:
        log.warning("seed: DB unreachable, skip (fail-soft): %s", e)
        return {**stats, "error": "db unreachable"}
    try:
        try:
            stats["provinces"] = seed_provinces(db)
        except Exception as e:
            log.warning("seed: provinces failed (fail-soft): %s", e)
            stats["provinces"] = {"error": str(e)}
        try:
            stats["toilets"] = seed_sample_toilets(db)
        except Exception as e:
            db.rollback()
            log.warning("seed: sample toilets failed (fail-soft): %s", e)
            stats["toilets"] = {"error": str(e)}
    finally:
        try:
            db.close()
        except Exception:
            pass
    log.info("seed done: %s", stats)
    return stats
