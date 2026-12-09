"""Elasticsearch cho tìm kiếm toilet (hosted trên Aiven...).

Dùng httpx REST trực tiếp thay vì package elasticsearch (repo chưa có dep
này, chỉ cần 4 thao tác: ensure index, bulk sync, index/delete 1 doc,
search text + geo). Không set ELASTICSEARCH_URL -> mọi hàm no-op và
caller tự fallback về PostGIS/ILIKE. Mọi lỗi ES đều fail-soft: search
trả None, sync/index chỉ log warning.
"""
import json
import logging
import threading

import httpx

from app.core.config import get_settings

log = logging.getLogger("wc-finder.elastic")

INDEX = "toilets"

# asciifolding: gõ "nha ve sinh" vẫn khớp "Nhà vệ sinh" (bỏ dấu 2 chiều).
MAPPING = {
    "settings": {
        "number_of_shards": 1,
        "number_of_replicas": 0,
        "analysis": {
            "analyzer": {
                "vi_fold": {
                    "type": "custom",
                    "tokenizer": "standard",
                    "filter": ["lowercase", "asciifolding"],
                }
            }
        },
    },
    "mappings": {
        "properties": {
            "name": {"type": "text", "analyzer": "vi_fold"},
            "address": {"type": "text", "analyzer": "vi_fold"},
            "toilet_type": {"type": "keyword"},
            "gender": {"type": "keyword"},
            "is_free": {"type": "boolean"},
            "wheelchair": {"type": "boolean"},
            "baby_changing": {"type": "boolean"},
            "bidet": {"type": "boolean"},
            "shower": {"type": "boolean"},
            "rating": {"type": "float"},
            "review_count": {"type": "integer"},
            "verification_status": {"type": "keyword"},
            "is_open_24h": {"type": "boolean"},
            "opening_hours": {"type": "keyword"},
            "location": {"type": "geo_point"},
        }
    },
}

SYNC_SQL = """
SELECT id::text AS id, name, address, toilet_type, gender, is_free, wheelchair,
  baby_changing, bidet, shower, rating, review_count, verification_status,
  is_open_24h, opening_hours,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude
FROM toilets
"""


def enabled() -> bool:
    return bool(get_settings().ELASTICSEARCH_URL)


def _client() -> httpx.Client:
    s = get_settings()
    auth = None
    if s.ELASTICSEARCH_USERNAME:
        auth = (s.ELASTICSEARCH_USERNAME, s.ELASTICSEARCH_PASSWORD or "")
    verify = s.ELASTICSEARCH_CA_CERT or s.ELASTICSEARCH_VERIFY
    url = s.ELASTICSEARCH_URL.rstrip("/")
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    return httpx.Client(
        base_url=url,
        auth=auth,
        verify=verify,
        timeout=10.0,
    )


def _ensure(client: httpx.Client) -> None:
    r = client.head(f"/{INDEX}")
    if r.status_code == 200:
        return
    if r.status_code != 404:
        r.raise_for_status()
    r = client.put(f"/{INDEX}", json=MAPPING)
    if r.status_code not in (200, 201):
        r.raise_for_status()


def _doc_from_row(row) -> dict:
    d = dict(row)
    d.pop("id", None)  # id đi qua _id của ES
    rating = d.get("rating")
    d["rating"] = float(rating) if rating is not None else None
    lat, lng = d.pop("latitude", None), d.pop("longitude", None)
    if lat is not None and lng is not None:
        d["location"] = {"lat": lat, "lon": lng}
    return d


def _bulk(client: httpx.Client, docs: list[dict]) -> int:
    lines: list[str] = []
    for doc in docs:
        lines.append(json.dumps({"index": {"_index": INDEX, "_id": doc["id"]}}))
        lines.append(json.dumps({k: v for k, v in doc.items() if k != "id"}))
    body = "\n".join(lines) + "\n"
    r = client.post("/_bulk", content=body,
                    headers={"Content-Type": "application/x-ndjson"})
    if r.status_code != 200:
        r.raise_for_status()
    data = r.json()
    if data.get("errors"):
        failed = sum(1 for it in data.get("items", []) if it.get("index", {}).get("error"))
        log.warning("elastic bulk: %s/%s docs lỗi", failed, len(docs))
    return len(docs)


def sync_all() -> dict:
    """Full reindex từ Postgres. Fail-soft: không bao giờ raise."""
    if not enabled():
        return {"skipped": "ELASTICSEARCH_URL not set"}
    try:
        return _sync_all()
    except Exception as e:
        log.warning("elastic sync failed (fail-soft): %s", e)
        return {"error": str(e)}


def _sync_all() -> dict:
    from sqlalchemy import text
    from app.core.database import SessionLocal

    total = 0
    db = SessionLocal()
    try:
        with _client() as client:
            _ensure(client)
            batch: list[dict] = []
            rows = db.execute(text(SYNC_SQL)).mappings()
            for row in rows:
                batch.append({"id": row["id"], **_doc_from_row(row)})
                if len(batch) >= 500:
                    total += _bulk(client, batch)
                    batch = []
            if batch:
                total += _bulk(client, batch)
            client.post(f"/{INDEX}/_refresh")
    finally:
        db.close()
    log.info("elastic sync done: %s docs", total)
    return {"indexed": total}


def index_doc(doc: dict) -> None:
    """Index 1 doc (dict có 'id'). Fail-soft, no-op khi ES chưa cấu hình."""
    if not enabled():
        return
    try:
        with _client() as client:
            _ensure(client)
            doc_id = doc["id"]
            client.put(f"/{INDEX}/_doc/{doc_id}",
                       json={k: v for k, v in doc.items() if k != "id"})
            client.post(f"/{INDEX}/_refresh")
    except Exception as e:
        log.warning("elastic index doc failed (fail-soft): %s", e)


def reindex_toilet(toilet_id: str) -> None:
    """Đọc lại 1 toilet từ DB rồi index (dùng sau khi đổi verification...)."""
    if not enabled():
        return
    try:
        from sqlalchemy import text
        from app.core.database import SessionLocal

        db = SessionLocal()
        try:
            row = db.execute(
                text(SYNC_SQL + " WHERE id = :id"), {"id": str(toilet_id)}
            ).mappings().first()
        finally:
            db.close()
        if row is not None:
            index_doc({"id": row["id"], **_doc_from_row(row)})
    except Exception as e:
        log.warning("elastic reindex failed (fail-soft): %s", e)


def search_ids(q: str, lat: float, lng: float, radius_m: int,
               limit: int, offset: int) -> dict | None:
    """Tìm text + geo. Trả {'ids': [...], 'total': n} hoặc None khi
    ES chưa cấu hình / lỗi để caller fallback PostGIS."""
    if not enabled():
        return None
    body = {
        "from": offset,
        "size": limit,
        "track_total_hits": True,
        "query": {
            "bool": {
                "must": [{
                    "multi_match": {
                        "query": q,
                        "fields": ["name^3", "address"],
                        "fuzziness": "AUTO",
                    }
                }],
                "filter": [{
                    "geo_distance": {
                        "distance": f"{radius_m}m",
                        "location": {"lat": lat, "lon": lng},
                    }
                }],
            }
        },
        "sort": [
            {"_score": {"order": "desc"}},
            {"_geo_distance": {
                "location": {"lat": lat, "lon": lng},
                "order": "asc", "unit": "m",
            }},
        ],
    }
    try:
        with _client() as client:
            r = client.post(f"/{INDEX}/_search", json=body)
            if r.status_code != 200:
                log.warning("elastic search http %s (fallback SQL)", r.status_code)
                return None
            data = r.json()
    except Exception as e:
        log.warning("elastic search failed (fallback SQL): %s", e)
        return None
    hits = data.get("hits", {})
    t = hits.get("total", 0)
    total = t.get("value", 0) if isinstance(t, dict) else int(t or 0)
    ids = [h["_id"] for h in hits.get("hits", [])]
    return {"ids": ids, "total": total}


def _under_pytest() -> bool:
    import sys
    return "pytest" in sys.modules


def start_sync_background(wait_for: threading.Thread | None = None) -> None:
    """Sync nền khi app start. wait_for: thread seed/OSM import cần đợi
    xong trước khi index (tối đa 5 phút) để không bỏ sót dữ liệu mới."""
    if not enabled() or _under_pytest():
        return

    def _bg() -> None:
        try:
            if wait_for is not None:
                wait_for.join(timeout=300)
        except Exception:
            pass
        sync_all()

    threading.Thread(target=_bg, daemon=True, name="elastic-sync").start()
    log.info("elastic: background sync started")
