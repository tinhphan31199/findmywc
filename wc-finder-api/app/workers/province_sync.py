"""Sync provinces + wards from provinces.open-api.vn v2 (post-2025 merge).

Usage:
    python -m app.workers.province_sync
    python -m app.workers.province_sync --province-code 79
"""
import argparse
import logging
import time

import httpx

BASE_URL = "https://provinces.open-api.vn/api/v2"
USER_AGENT = "wc-finder/0.1"
NOMINATIM = "https://nominatim.openstreetmap.org/search"

log = logging.getLogger("province_sync")


def build_province_record(raw: dict) -> dict:
    code = raw.get("code")
    if code is None:
        raise ValueError("province missing code")
    return {
        "code": int(code),
        "name": raw.get("name"),
        "codename": raw.get("codename"),
        "division_type": raw.get("division_type"),
        "phone_code": raw.get("phone_code"),
    }


def build_ward_record(raw: dict) -> dict:
    code = raw.get("code")
    if code is None:
        raise ValueError("ward missing code")
    return {
        "code": int(code),
        "name": raw.get("name"),
        "codename": raw.get("codename"),
        "division_type": raw.get("division_type"),
        "province_code": raw.get("province_code"),
    }


def fetch_provinces() -> list:
    resp = httpx.get(
        f"{BASE_URL}/p/",
        headers={"User-Agent": USER_AGENT},
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    return data if isinstance(data, list) else []


# Timestamp request Nominatim gần nhất: throttle theo khoảng cách thực
# giữa các request thay vì sleep cứng 1s (tiết kiệm ~30-40%).
_last_geo_ts: float = 0.0


def geocode_place(query: str) -> tuple[float | None, float | None]:
    """Nominatim search -> (lat, lon). Fail-soft: (None, None) on any error."""
    global _last_geo_ts
    try:
        # Nominatim usage policy: max 1 req/s — chỉ sleep phần còn thiếu
        # vì bản thân request HTTP đã tốn vài trăm ms.
        wait = 1.0 - (time.monotonic() - _last_geo_ts)
        if wait > 0:
            time.sleep(wait)
        resp = httpx.get(
            NOMINATIM,
            params={"q": query, "format": "jsonv2", "limit": 1},
            headers={"User-Agent": USER_AGENT},
            timeout=30,
        )
        _last_geo_ts = time.monotonic()
        resp.raise_for_status()
        data = resp.json()
        if not data:
            return (None, None)
        first = data[0]
        return (float(first["lat"]), float(first["lon"]))
    except Exception as e:
        log.warning("geocode %r failed (fail-soft): %s", query, e)
        return (None, None)


def fetch_province_detail(province_code: int) -> dict:
    """GET /p/{code}?depth=2 -> full province payload (incl. wards)."""
    resp = httpx.get(
        f"{BASE_URL}/p/{province_code}",
        params={"depth": 2},
        headers={"User-Agent": USER_AGENT},
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    if not isinstance(data, dict):
        raise ValueError(f"unexpected province payload for {province_code}")
    return data


def fetch_wards(province_code: int) -> list:
    data = fetch_province_detail(province_code)
    wards = data.get("wards", [])
    # enrich province_code (API already includes it, but be tolerant)
    for w in wards:
        w.setdefault("province_code", data.get("code", province_code))
    return wards


def geocode_missing_wards(db, province_code: int, province_name: str | None,
                          stats: dict, limit: int | None = None) -> None:
    """Geocode các ward chưa có tọa độ (fail-soft, 1 req/s theo policy).
    Chỉ chạy cho ward latitude IS NULL + order by code nên rerun/chia
    đợt (limit) không tốn request lại, không trùng."""
    from sqlalchemy import select
    from app.models.province import Ward

    try:
        stmt = (select(Ward).where(
                    Ward.province_code == province_code,
                    Ward.latitude.is_(None),
                ).order_by(Ward.code))
        if limit is not None:
            stmt = stmt.limit(limit)
        missing = db.execute(stmt).scalars().all()
    except Exception as e:
        log.warning("query missing wards %s failed (fail-soft): %s", province_code, e)
        return
    for w in missing:
        try:
            query = f"{w.name}, {province_name or ''}, Vietnam".strip(", ")
            lat, lon = geocode_place(query)
            if lat is not None:
                w.latitude, w.longitude = lat, lon
                db.commit()
                stats["geocoded_wards"] = stats.get("geocoded_wards", 0) + 1
        except Exception as e:
            db.rollback()
            log.warning("geocode ward %s failed (fail-soft): %s", w.code, e)


def upsert_province(db, record: dict) -> None:
    from sqlalchemy.dialects.postgresql import insert
    from app.models.province import Province

    stmt = insert(Province).values(**record)
    stmt = stmt.on_conflict_do_update(
        index_elements=["code"],
        set_={k: stmt.excluded[k] for k in ("name", "codename", "division_type", "phone_code")},
    )
    db.execute(stmt)


def upsert_ward(db, record: dict) -> None:
    from sqlalchemy.dialects.postgresql import insert
    from app.models.province import Ward

    stmt = insert(Ward).values(**record)
    stmt = stmt.on_conflict_do_update(
        index_elements=["code"],
        # KHÔNG đưa latitude/longitude vào đây: upsert chỉ đồng bộ tên,
        # tọa độ do geocode điền riêng nên rerun không bị ghi đè null.
        set_={k: stmt.excluded[k] for k in ("name", "codename", "division_type", "province_code")},
    )
    db.execute(stmt)


def run_all(geocode: bool = True, geocode_wards: bool = False,
            max_wards: int | None = None) -> dict:
    try:
        from app.core.database import SessionLocal

        db = SessionLocal()
    except Exception as e:
        log.warning("DB unreachable, skipping province sync (fail-soft): %s", e)
        return {"provinces": 0, "wards": 0, "error": "db unreachable"}
    stats: dict = {"provinces": 0, "wards": 0, "geocoded_wards": 0, "errors": []}
    try:
        try:
            raws = fetch_provinces()
        except Exception as e:
            log.warning("fetch provinces failed (fail-soft): %s", e)
            return {"provinces": 0, "wards": 0, "error": str(e)}
        for raw in raws:
            try:
                rec = build_province_record(raw)
                upsert_province(db, rec)
                db.commit()
                stats["provinces"] += 1
            except Exception as e:
                db.rollback()
                log.warning("upsert province %s failed (fail-soft): %s", raw.get("code"), e)
                stats["errors"].append({"province": raw.get("code"), "error": str(e)})
                continue
            if geocode:
                try:
                    from app.models.province import Province
                    lat, lon = geocode_place(rec["name"])
                    if lat is not None:
                        p = db.get(Province, rec["code"])
                        if p is not None:
                            p.latitude, p.longitude = lat, lon
                            db.commit()
                except Exception as e:
                    db.rollback()
                    log.warning("geocode province %s failed (fail-soft): %s", rec["code"], e)
            try:
                wards = fetch_wards(rec["code"])
            except Exception as e:
                log.warning("fetch wards %s failed (fail-soft): %s", rec["code"], e)
                stats["errors"].append({"province": rec["code"], "error": str(e)})
                continue
            for w in wards:
                try:
                    wrec = build_ward_record(w)
                    with db.begin_nested():
                        upsert_ward(db, wrec)
                    stats["wards"] += 1
                except Exception as e:
                    log.warning("upsert ward failed (fail-soft): %s", e)
                    continue
            db.commit()
            if geocode_wards:
                geocode_missing_wards(db, rec["code"], rec.get("name"),
                                      stats, limit=max_wards)
    finally:
        try:
            db.close()
        except Exception:
            pass
    log.info("province sync done: %s", stats)
    try:
        from app.core.cache import invalidate_province_cache
        invalidate_province_cache()
    except Exception:
        pass
    return stats


def run_one(province_code: int, geocode: bool = True,
            geocode_wards: bool = False,
            max_wards: int | None = None) -> dict:
    try:
        from app.core.database import SessionLocal

        db = SessionLocal()
    except Exception:
        return {"provinces": 0, "wards": 0, "error": "db unreachable"}
    stats: dict = {"provinces": 0, "wards": 0, "geocoded_wards": 0,
                   "province_code": province_code}
    try:
        try:
            detail = fetch_province_detail(province_code)
        except Exception as e:
            log.warning("fetch province %s failed (fail-soft): %s", province_code, e)
            return {"provinces": 0, "wards": 0, "error": str(e), "province_code": province_code}
        try:
            upsert_province(db, build_province_record(detail))
            db.commit()
            stats["provinces"] += 1
        except Exception as e:
            db.rollback()
            log.warning("upsert province %s failed (fail-soft): %s", province_code, e)
            return {"provinces": 0, "wards": 0, "error": str(e), "province_code": province_code}
        wards = detail.get("wards", [])
        for w in wards:
            w.setdefault("province_code", detail.get("code", province_code))
        for w in wards:
            try:
                wrec = build_ward_record(w)
                with db.begin_nested():
                    upsert_ward(db, wrec)
                stats["wards"] += 1
            except Exception as e:
                log.warning("upsert ward failed (fail-soft): %s", e)
        db.commit()
        if geocode_wards:
            geocode_missing_wards(db, province_code, detail.get("name"),
                                  stats, limit=max_wards)
    finally:
        try:
            db.close()
        except Exception:
            pass
    try:
        from app.core.cache import invalidate_province_cache
        invalidate_province_cache()
    except Exception:
        pass
    return stats


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--province-code", type=int, default=None)
    ap.add_argument("--skip-geocode", action="store_true",
                    help="skip Nominatim geocoding of provinces (nhanh)")
    ap.add_argument("--geocode-wards", action="store_true",
                    help="geocode tọa độ ward (CHẬM: ~1 req/s Nominatim, "
                         "chỉ chạy ward chưa có tọa độ nên chạy lại để resume)")
    ap.add_argument("--max-wards", type=int, default=None,
                    help="giới hạn số ward geocode mỗi lần chạy (kết hợp "
                         "chạy lại nhiều lần để chia nhỏ)")
    args = ap.parse_args()
    if args.province_code:
        print(run_one(args.province_code, geocode=not args.skip_geocode,
                      geocode_wards=args.geocode_wards,
                      max_wards=args.max_wards))
    else:
        print(run_all(geocode=not args.skip_geocode,
                      geocode_wards=args.geocode_wards,
                      max_wards=args.max_wards))
