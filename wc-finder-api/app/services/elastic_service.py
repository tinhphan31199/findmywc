"""OpenSearch cho tìm kiếm toilet (Aiven OpenSearch...).

Dùng opensearch-py (client chính thức) thay vì REST thủ công. Hỗ trợ
ELASTICSEARCH_URL chứa luôn credentials dạng
https://user:pass@host:port; nếu không có, dùng ELASTICSEARCH_USERNAME/
ELASTICSEARCH_PASSWORD. Không set URL -> mọi hàm no-op và caller tự
fallback về PostGIS/ILIKE. Mọi lỗi đều fail-soft: search trả None,
sync/index chỉ log warning.
"""
import json
import logging
import os
import sys
import threading
import time
from urllib.parse import unquote, urlsplit

from app.core.config import get_settings

log = logging.getLogger("wc-finder.elastic")
# opensearch-py tự log WARNING kèm full traceback mỗi lần lỗi kết nối; wrapper
# fail-soft đã log 1 dòng gọn nên hạ logger của thư viện xuống ERROR.
logging.getLogger("opensearch").setLevel(logging.ERROR)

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
            "ward": {"type": "text", "analyzer": "vi_fold"},
            "landmarks": {"type": "text", "analyzer": "vi_fold"},
            "toilet_type": {"type": "keyword"},
            "gender": {"type": "keyword"},
            "is_free": {"type": "boolean"},
            "wheelchair": {"type": "boolean"},
            "baby_changing": {"type": "boolean"},
            "bidet": {"type": "boolean"},
            "shower": {"type": "boolean"},
            "has_parking": {"type": "boolean"},
            "rating": {"type": "float"},
            "review_count": {"type": "integer"},
            "verification_status": {"type": "keyword"},
            "is_open_24h": {"type": "boolean"},
            "opening_hours": {"type": "keyword"},
            "location": {"type": "geo_point"},
        }
    },
}

CONTEXT_PROPERTIES = {
    "ward": {"type": "text", "analyzer": "vi_fold"},
    "landmarks": {"type": "text", "analyzer": "vi_fold"},
    "has_parking": {"type": "boolean"},
}

SYNC_SQL = """
SELECT id::text AS id, name, address, ward, landmarks, toilet_type, gender, is_free, wheelchair,
  baby_changing, bidet, shower, has_parking, rating, review_count, verification_status,
  is_open_24h, opening_hours,
  ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude
FROM toilets
"""


def enabled() -> bool:
    return bool(get_settings().ELASTICSEARCH_URL)


# ES vừa lỗi kết nối -> tạm bỏ qua trong ít giây để mỗi request ghi không
# phải chờ DNS/connect lại và không spam log; search tự fallback SQL.
DOWN_COOLDOWN_S = 60.0
_down_until = 0.0


def _is_down() -> bool:
    return time.monotonic() < _down_until


def _mark_down() -> None:
    global _down_until
    _down_until = time.monotonic() + DOWN_COOLDOWN_S


# Tái sử dụng 1 client OpenSearch cho cả process (connection pool + TLS
# handshake không lặp lại mỗi call); tạo lại khi settings đổi.
_client_cache = None
_client_cfg: tuple | None = None
_ensured = False


def _client():
    from opensearchpy import OpenSearch

    global _client_cache, _client_cfg, _ensured
    s = get_settings()
    raw = (s.ELASTICSEARCH_URL or "").strip()
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw
    u = urlsplit(raw)
    user = unquote(u.username) if u.username else s.ELASTICSEARCH_USERNAME
    pwd = unquote(u.password) if u.password else s.ELASTICSEARCH_PASSWORD
    ca = s.ELASTICSEARCH_CA_CERT
    if ca and not os.path.exists(ca):
        # File CA không tồn tại trên máy deploy: bỏ qua thay vì crash cả
        # request như ssl context của httpx (FileNotFoundError errno 2).
        log.warning("elastic: CA cert %r not found, ignored", ca)
        ca = None
    cfg = (raw, user, pwd, ca, s.ELASTICSEARCH_VERIFY)
    if _client_cache is not None and _client_cfg == cfg:
        return _client_cache
    kwargs = dict(
        hosts=[{"host": u.hostname,
                "port": u.port or (443 if u.scheme == "https" else 80)}],
        use_ssl=(u.scheme == "https"),
        verify_certs=s.ELASTICSEARCH_VERIFY,
        ssl_show_warn=False,
        timeout=10,
        max_retries=0,
    )
    if user:
        kwargs["http_auth"] = (user, pwd or "")
    if ca:
        kwargs["ca_certs"] = ca
    _client_cache = OpenSearch(**kwargs)
    _client_cfg = cfg
    _ensured = False
    return _client_cache


def _ensure(client) -> None:
    global _ensured
    if _ensured:
        return
    if not client.indices.exists(index=INDEX):
        client.indices.create(index=INDEX, body=MAPPING)
    else:
        # Existing indices need the newer context fields mapped explicitly.
        try:
            put_mapping = getattr(client.indices, "put_mapping", None)
            if put_mapping is not None:
                put_mapping(index=INDEX, body={"properties": CONTEXT_PROPERTIES})
        except Exception as e:
            log.warning("elastic put_mapping failed (fail-soft): %s", e)
    _ensured = True


def _doc_from_row(row) -> dict:
    d = dict(row)
    d.pop("id", None)  # id đi qua _id của ES
    rating = d.get("rating")
    d["rating"] = float(rating) if rating is not None else None
    lat, lng = d.pop("latitude", None), d.pop("longitude", None)
    if lat is not None and lng is not None:
        d["location"] = {"lat": lat, "lon": lng}
    return d


def _bulk(client, docs: list[dict]) -> int:
    lines: list[str] = []
    for doc in docs:
        lines.append(json.dumps({"index": {"_index": INDEX, "_id": doc["id"]}}))
        lines.append(json.dumps({k: v for k, v in doc.items() if k != "id"}))
    data = client.bulk(body="\n".join(lines) + "\n")
    if data.get("errors"):
        failed = sum(1 for it in data.get("items", []) if it.get("index", {}).get("error"))
        log.warning("elastic bulk: %s/%s docs lỗi", failed, len(docs))
    return len(docs)


def sync_all() -> dict:
    """Full reindex từ Postgres. Fail-soft: không bao giờ raise."""
    if not enabled():
        return {"skipped": "ELASTICSEARCH_URL not set"}
    global _down_until
    _down_until = 0.0  # sync tường minh luôn thử lại dù đang trong cooldown
    try:
        return _sync_all()
    except Exception as e:
        _mark_down()
        log.warning("elastic sync failed (fail-soft): %s", e)
        return {"error": str(e)}


def _sync_all() -> dict:
    from sqlalchemy import text
    from app.core.database import SessionLocal

    total = 0
    db = SessionLocal()
    try:
        client = _client()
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
        client.indices.refresh(index=INDEX)
    finally:
        db.close()
    log.info("elastic sync done: %s docs", total)
    return {"indexed": total}


def index_doc(doc: dict) -> None:
    """Index 1 doc (dict có 'id'). Fail-soft, no-op khi ES chưa cấu hình."""
    if not enabled() or _is_down():
        return
    try:
        client = _client()
        _ensure(client)
        client.index(index=INDEX, id=doc["id"],
                     body={k: v for k, v in doc.items() if k != "id"})
    except Exception as e:
        _mark_down()
        log.warning("elastic index doc failed (fail-soft): %s", e)


def delete_doc(toilet_id: str) -> None:
    """Xoá 1 doc khỏi index (dùng khi xoá toilet). Fail-soft, no-op nếu ES chưa cấu hình."""
    if not enabled() or _is_down():
        return
    try:
        client = _client()
        _ensure(client)
        client.delete(index=INDEX, id=str(toilet_id), ignore=[404])
    except Exception as e:
        _mark_down()
        log.warning("elastic delete doc failed (fail-soft): %s", e)


def reindex_toilet(toilet_id: str) -> None:
    """Đọc lại 1 toilet từ DB rồi index (dùng sau khi đổi verification...)."""
    if not enabled() or _is_down():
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
        _mark_down()
        log.warning("elastic reindex failed (fail-soft): %s", e)


def search_ids(q: str, lat: float, lng: float,
               limit: int, offset: int) -> dict | None:
    """Tìm text + geo. Trả {'ids': [...], 'total': n} hoặc None khi
    ES chưa cấu hình / lỗi để caller fallback PostGIS.

    Semantics "contains": từ khóa chỉ cần xuất hiện trong name hoặc
    address là ra (address đã gồm khu phố/phường/quận/tỉnh do importer
    ghép nên phủ luôn "location"). Khớp theo cụm từ (các token liền nhau,
    bỏ dấu), từ cuối được phép là tiền tố để hỗ trợ gõ dở. Không dùng
    fuzziness/OR-token vì sẽ trả cả kết quả không chứa từ khóa (vd "binh
    thanh" khớp mọi địa chỉ có chữ "thành" trong "Thành phố Hồ Chí Minh").
    Không lọc theo bán kính: từ khóa khớp ở đâu cũng trả (khoảng cách chỉ
    là tiêu chí phụ khi cùng điểm relevance)."""
    if not enabled() or _is_down():
        return None
    body = {
        "from": offset,
        "size": limit,
        "track_total_hits": True,
        "query": {
            "bool": {
                "should": [
                    {"match_phrase_prefix": {
                        "name": {"query": q, "boost": 6}}},
                    {"match_phrase_prefix": {
                        "landmarks": {"query": q, "boost": 4}}},
                    {"match_phrase_prefix": {
                        "address": {"query": q, "boost": 2}}},
                    {"match_phrase_prefix": {
                        "ward": {"query": q, "boost": 2}}},
                ],
                "minimum_should_match": 1,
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
        client = _client()
        data = client.search(index=INDEX, body=body)
    except Exception as e:
        _mark_down()
        log.warning("elastic search failed (fallback SQL): %s", e)
        return None
    hits = data.get("hits", {})
    t = hits.get("total", 0)
    total = t.get("value", 0) if isinstance(t, dict) else int(t or 0)
    ids = [h["_id"] for h in hits.get("hits", [])]
    return {"ids": ids, "total": total}


def _under_pytest() -> bool:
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
