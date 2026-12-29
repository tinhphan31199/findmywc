import math
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, Query, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.api.routes.reviews import recalc_toilet_rating
from app.api.routes.uploads import _asset_base, _resolve_url
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_optional_user
from app.models.gamification import ContributionEvent, ToiletVerification
from app.models.photo import ToiletPhoto
from app.models.report import Report
from app.models.review import Review
from app.models.toilet import Toilet
from app.repositories.toilet_repository import (
    search_nearby, search_nearby_with_total, count_nearby, items_by_ids)
from app.services import elastic_service
from app.services.place_search_service import resolve_places
from app.services.ai_search_service import normalize_criteria, resolve_search_origin
from app.services.gamification_service import (
    ACTION_TOILET_ADDED,
    get_gamification_summary,
    record_contribution,
    resolve_province,
)
from app.services.search_service import (
    apply_open_filter,
    is_open_now,
    rank_items,
)
from app.services.text_utils import display_name
from app.services.toilet_sync import sync_photos, sync_reviews
from app.core.cache import cache_key, cache_get, cache_set, invalidate_nearby_cache
from app.schemas.toilet import (
    AiSearchRequest, ToiletCreateRequest, ToiletFields, ToiletUpdateRequest)
from app.core.rate_limit import limiter, user_or_ip_key
from app.workers.osm_import import parse_opening_hours

router = APIRouter(prefix="/toilets", tags=["toilets"])


def _pick_selected_place(places: list[dict], lat: float, lng: float):
    """Chọn ứng viên khớp toạ độ client gửi (sai số ~300m)."""
    best = None
    best_d = None
    for place in places:
        try:
            plat = float(place["latitude"])
            plng = float(place["longitude"])
        except (KeyError, TypeError, ValueError):
            continue
        d = math.hypot(
            plat - lat,
            (plng - lng) * math.cos(math.radians(lat)),
        )
        if best_d is None or d < best_d:
            best, best_d = place, d
    if best is not None and best_d is not None and best_d <= 0.003:
        return best
    return None


def _nearby_search(db: Session, *, lat: float, lng: float, radius: int, limit: int,
                   offset: int, free_only: bool | None, wheelchair: bool | None,
                   gender: str | None, open_now: bool | None, toilet_type: str | None,
                   q: str | None, place_lat: float | None, place_lng: float | None,
                   sort: str) -> dict:
    """Luồng tìm WC quanh một tâm: cache -> resolve địa danh -> ES/ILIKE -> rank.

    GET /nearby và POST /ai-search dùng chung một hàm để tiêu chí do Gemini Nano
    sinh ra đi qua đúng bộ lọc/đường dẫn đã kiểm chứng, không có cửa sau nào.
    """
    # P0 supported distance only; Phase 3 adds smart (weighted) and rating.
    # Other values fall back to distance.
    if sort not in ("distance", "smart", "rating"):
        sort = "distance"
    # Lọc theo loại (vd GAS_STATION cho "Cây xăng"): chuẩn hoá enum viết hoa.
    if toilet_type:
        toilet_type = toilet_type.strip().upper()
    q = (q or "").strip() or None
    selected_coords = (
        (place_lat, place_lng)
        if q and place_lat is not None and place_lng is not None
        else None
    )
    selected_key = (
        f":pl={round(selected_coords[0], 5)},{round(selected_coords[1], 5)}"
        if selected_coords else ""
    )
    filters = (f"r={radius}:l={limit}:o={offset}:f={free_only}:w={wheelchair}"
               f":g={gender}:t={toilet_type}:o={open_now}:s={sort}:q={(q or '').lower()}"
               f"{selected_key}")
    key = cache_key(lat, lng, filters)
    hit = cache_get(key)
    if hit is not None:
        return hit
    resolved_places: list[dict] = []
    resolved_place = None
    search_q = q
    if q:
        resolved_places = resolve_places(q, lat, lng)
        if selected_coords is not None:
            picked = _pick_selected_place(
                resolved_places, selected_coords[0], selected_coords[1])
            if picked is None:
                picked = {
                    "name": q[:255],
                    "address": None,
                    "latitude": float(selected_coords[0]),
                    "longitude": float(selected_coords[1]),
                    "source": "SELECTED",
                }
                resolved_places = [picked, *resolved_places][:5]
            resolved_place = picked
        elif resolved_places:
            resolved_place = resolved_places[0]
        if resolved_place:
            # Query WCs around the selected landmark instead of filtering by text.
            lat = float(resolved_place["latitude"])
            lng = float(resolved_place["longitude"])
            search_q = None
    if search_q:
        # ES-first: text search bỏ dấu, khớp cụm từ trong name/address/ward/landmarks;
        # không giới hạn bán kính — từ khóa khớp ở đâu cũng trả, rank theo
        # relevance rồi khoảng cách. Lỗi/chưa cấu hình -> ILIKE.
        es = elastic_service.search_ids(search_q, lat, lng, limit, offset)
        if es is not None:
            items = items_by_ids(db, es["ids"], lat, lng, free_only, wheelchair,
                                 gender, open_now, toilet_type)
            items = apply_open_filter(items, open_now)
            # Filter SQL có thể loại bớt so với total của ES -> chặn total ảo.
            total = es["total"] if len(items) == len(es["ids"]) else offset + len(items)
            resp = {"items": items, "total": total}
            cache_set(key, resp, ttl=60)
            return resp
        # ILIKE không hiểu % _ -> đổi thành space để khỏi thành wildcard.
        search_q = search_q.replace("%", " ").replace("_", " ")
    # Over-fetch when filtering by open state: the SQL pre-filter is
    # is_open_24h-based, so widen the pool then tighten in Python with the
    # hours-aware resolved open_now. Pool luôn lấy từ đầu rồi cắt theo
    # offset để không hụt trang khi filter Python loại bớt dòng.
    if open_now is None:
        # P2: path phổ biến nhất chỉ cần 1 query (items + total).
        items, total = search_nearby_with_total(db, lat, lng, radius, limit, free_only, wheelchair,
                                                gender, open_now, toilet_type=toilet_type,
                                                offset=offset, q=search_q)
        items = apply_open_filter(items, open_now)[:limit]
    else:
        pool = search_nearby(db, lat, lng, radius, min(100, (offset + limit) * 5),
                             free_only, wheelchair, gender, open_now, toilet_type=toilet_type,
                             q=search_q)
        items = apply_open_filter(pool, open_now)[offset:offset + limit]
        total = count_nearby(db, lat, lng, radius, free_only, wheelchair, gender, open_now,
                             toilet_type=toilet_type, q=search_q)
    items = rank_items(items, radius, sort)
    resp = {"items": items, "total": total}
    if resolved_place is not None:
        resp["place"] = resolved_place
    if resolved_places:
        resp["places"] = resolved_places
    cache_set(key, resp, ttl=60)
    return resp


@router.get("/nearby")
@limiter.limit("60/minute")
def nearby(request: Request, lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
           radius: int = Query(2000, ge=100, le=10000), limit: int = Query(20, ge=1, le=100),
           offset: int = Query(0, ge=0),
           free_only: bool | None = None, wheelchair: bool | None = None,
           gender: str | None = None, open_now: bool | None = None,
           toilet_type: str | None = None,
           q: str | None = Query(None, max_length=100),
           place_lat: float | None = Query(None, ge=-90, le=90),
           place_lng: float | None = Query(None, ge=-180, le=180),
           sort: str = Query("distance"),
           db: Session = Depends(get_db)):
    return _nearby_search(
        db, lat=lat, lng=lng, radius=radius, limit=limit, offset=offset,
        free_only=free_only, wheelchair=wheelchair, gender=gender,
        open_now=open_now, toilet_type=toilet_type, q=q,
        place_lat=place_lat, place_lng=place_lng, sort=sort,
    )


@router.post("/ai-search")
@limiter.limit("30/minute")
def ai_search(request: Request, body: AiSearchRequest,
              db: Session = Depends(get_db)):
    """AI Search (SPEC §4): server re-validate JSON từ Gemini Nano rồi truy vấn.

    Tâm tìm ưu tiên `currentLocation` (GPS hiện tại của người dùng) nếu client
    gửi kèm, nếu không dùng `location`; cả hai đều từ fix định vị thật, còn
    toạ độ model tự bịa không có chỗ trong schema nên không thể lái kết quả.
    """
    params, ignored = normalize_criteria(body.criteria)
    lat, lng = resolve_search_origin(body.location, body.current_location)
    resp = _nearby_search(
        db, lat=lat, lng=lng,
        limit=body.limit, offset=0, gender=None,
        place_lat=None, place_lng=None, **params,
    )
    resp["applied"] = {
        "radius": params["radius"],
        "sortBy": params["sort"],
        "isFree": params["free_only"],
        "openNow": params["open_now"],
        "wheelchair": params["wheelchair"],
        "toiletType": params["toilet_type"],
        "query": params["q"],
    }
    resp["ignored"] = ignored
    return resp


@router.get("/duplicates")
@limiter.limit("60/minute")
def duplicates(request: Request, lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180),
               radius: int = Query(30, ge=1, le=100),
               db: Session = Depends(get_db)):
    items = search_nearby(db, lat, lng, radius, 5)
    return {"items": items, "total": len(items)}


@router.get("/{toilet_id}")
@limiter.limit("60/minute")
def detail(request: Request, toilet_id: str,
           asset_base: str | None = Query(None),
           db: Session = Depends(get_db)):
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t or getattr(t, "status", "ACTIVE") not in (None, "ACTIVE"):
        # Toilet bị admin ẩn (status != ACTIVE) coi như không tồn tại.
        raise HTTPException(404, "not found")
    row = db.execute(
        text("SELECT ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude "
             "FROM toilets WHERE id = :id"),
        {"id": str(tid)},
    ).mappings().first()
    lat = row["latitude"] if row else None
    lng = row["longitude"] if row else None
    open_state = is_open_now(t.is_open_24h, t.opening_hours)
    if open_state is None:
        open_state = t.is_open_24h
    try:
        urls = db.execute(select(ToiletPhoto.url).where(
            ToiletPhoto.toilet_id == tid, ToiletPhoto.status == "ACTIVE",
            # Ẩn ảnh do công cụ AI cũ tự gắn (user_id="AI"): ảnh web thường lệch
            # địa điểm (vd ảnh phòng khách sạn) -> chỉ trả ảnh cộng đồng.
            ToiletPhoto.user_id != "AI")
            .order_by(ToiletPhoto.created_at.desc())).scalars().all()
        s = get_settings()
        base = _asset_base(request, asset_base)
        photos = [_resolve_url(u, base, s.S3_BUCKET) for u in urls]
    except Exception:
        photos = []
    return {
        "id": str(t.id),
        "name": display_name(t.name),
        "toilet_type": t.toilet_type,
        "source": t.source,
        "address": t.address,
        "ward": getattr(t, "ward", None),
        "landmarks": getattr(t, "landmarks", None),
        "content": t.content,
        "gender": t.gender,
        "location": {"latitude": lat, "longitude": lng},
        "rating": float(t.rating) if t.rating is not None else None,
        "review_count": t.review_count,
        "is_free": t.is_free,
        "has_parking": getattr(t, "has_parking", None),
        "open_now": open_state,
        "opening_hours": t.opening_hours,
        "opening_time": t.opening_time,
        "closing_time": t.closing_time,
        "features": {
            "wheelchair": t.wheelchair,
            "baby_changing": t.baby_changing,
            "bidet": t.bidet,
            "shower": t.shower,
        },
        "verification": {
            "status": t.verification_status,
            "last_verified_at": t.last_verified_at.isoformat() if getattr(t, "last_verified_at", None) else None,
        },
        "photos": list(photos),
    }


_STORED_FEATURES = ("wheelchair", "baby_changing", "bidet", "shower")


def _enum_value(v):
    return v.value if hasattr(v, "value") else v


def _coords(lat: float, lng: float):
    return func.ST_GeogFromText(f"POINT({lng} {lat})")


def _toilet_or_404(db: Session, toilet_id: str) -> Toilet:
    try:
        tid = uuid.UUID(str(toilet_id))
    except (ValueError, AttributeError):
        raise HTTPException(404, "not found")
    t = db.get(Toilet, tid)
    if not t:
        raise HTTPException(404, "not found")
    return t


def _apply_features(t: Toilet, features) -> None:
    if features is None:
        for key in _STORED_FEATURES:
            setattr(t, key, None)
        return
    for key in _STORED_FEATURES:
        if key in features.model_fields_set:
            setattr(t, key, getattr(features, key))


def _apply_score_overrides(t: Toilet, payload: ToiletFields) -> None:
    fields = payload.model_fields_set
    if "rating" in fields:
        t.rating = round(payload.rating, 2) if payload.rating is not None else None
    if "cleanliness_score" in fields:
        t.cleanliness_score = (
            round(payload.cleanliness_score, 2) if payload.cleanliness_score is not None else None)
    if "review_count" in fields:
        t.review_count = payload.review_count if payload.review_count is not None else 0


def _index_doc(t: Toilet, lat: float, lng: float) -> dict:
    return {
        "id": str(t.id), "name": t.name, "address": t.address,
        "ward": getattr(t, "ward", None), "landmarks": getattr(t, "landmarks", None),
        "toilet_type": t.toilet_type, "gender": t.gender,
        "is_free": t.is_free, "wheelchair": t.wheelchair,
        "baby_changing": t.baby_changing, "bidet": t.bidet, "shower": t.shower,
        "has_parking": getattr(t, "has_parking", None),
        "rating": float(t.rating) if t.rating is not None else None,
        "review_count": t.review_count or 0,
        "verification_status": t.verification_status,
        "is_open_24h": t.is_open_24h, "opening_hours": t.opening_hours,
        "location": {"lat": lat, "lon": lng},
    }


def _photo_json(p: ToiletPhoto) -> dict:
    return {
        "id": str(p.id), "url": p.url, "thumbnail_url": p.thumbnail_url,
        "user_id": p.user_id, "status": p.status,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


def _manage_response(db: Session, t: Toilet) -> dict:
    """Trạng thái toilet sau khi thêm/cập nhật: ảnh địa điểm (status != DELETED)
    và reviews kèm ảnh thảo luận."""
    place_photos = db.execute(select(ToiletPhoto).where(
        ToiletPhoto.toilet_id == t.id, ToiletPhoto.review_id.is_(None),
        ToiletPhoto.status != "DELETED")
        .order_by(ToiletPhoto.created_at.desc())).scalars().all()
    reviews = db.execute(select(Review).where(Review.toilet_id == t.id)
                         .order_by(Review.created_at.desc())).scalars().all()
    photos_by_review: dict[uuid.UUID, list] = {}
    if reviews:
        rows = db.execute(select(ToiletPhoto).where(
            ToiletPhoto.toilet_id == t.id,
            ToiletPhoto.review_id.in_([r.id for r in reviews]),
            ToiletPhoto.status != "DELETED")
            .order_by(ToiletPhoto.created_at.desc())).scalars().all()
        for p in rows:
            photos_by_review.setdefault(p.review_id, []).append(_photo_json(p))
    return {
        "ok": True,
        "id": str(t.id),
        "name": t.name,
        "address": t.address,
        "ward": getattr(t, "ward", None),
        "landmarks": getattr(t, "landmarks", None),
        "content": t.content,
        "status": t.status,
        "verification_status": t.verification_status,
        "source": t.source,
        "source_id": t.source_id,
        "has_parking": getattr(t, "has_parking", None),
        "rating": float(t.rating) if t.rating is not None else None,
        "review_count": t.review_count or 0,
        "cleanliness_score": (
            float(t.cleanliness_score) if t.cleanliness_score is not None else None),
        "photos": [_photo_json(p) for p in place_photos],
        "reviews": [
            {
                "id": str(r.id),
                "user_id": r.user_id,
                "rating": r.rating,
                "cleanliness": r.cleanliness,
                "comment": r.comment,
                "visited_at": r.visited_at.isoformat() if r.visited_at else None,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "photos": photos_by_review.get(r.id, []),
            }
            for r in reviews
        ],
    }


def _do_create(payload: ToiletCreateRequest, user_id: str | None, db: Session,
               background: BackgroundTasks):
    existing = search_nearby(db, payload.latitude, payload.longitude, 30, 5)
    if existing:
        return JSONResponse(status_code=409,
                            content={"detail": "possible duplicate", "suggestions": existing})
    feats = payload.features.model_dump(exclude_none=False) if payload.features else {}
    opening_hours = (payload.opening_hours or "").strip()[:100] or None
    opening_time = payload.opening_time
    closing_time = payload.closing_time
    if (not opening_time or not closing_time) and opening_hours:
        pt, pc = parse_opening_hours(opening_hours)
        opening_time = opening_time or pt
        closing_time = closing_time or pc
    # Cột created_at/updated_at của toilets là DateTime không timezone -> lưu UTC naive.
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    t = Toilet(
        name=(payload.name or "").strip()[:255] or None,
        address=payload.address,
        ward=(payload.ward or "").strip()[:255] or None,
        landmarks=(payload.landmarks or "").strip()[:2000] or None,
        content=payload.content,
        toilet_type=_enum_value(payload.type),
        gender=_enum_value(payload.gender),
        is_free=payload.is_free,
        has_parking=payload.has_parking,
        is_open_24h=payload.is_open_24h,
        opening_hours=opening_hours,
        opening_time=opening_time,
        closing_time=closing_time,
        wheelchair=feats.get("wheelchair"),
        baby_changing=feats.get("baby_changing"),
        bidet=feats.get("bidet"),
        shower=feats.get("shower"),
        verification_status=payload.verification_status or "UNVERIFIED",
        status=payload.status or "ACTIVE",
        source=(payload.source or "").strip()[:50] or "COMMUNITY",
        source_id=(payload.source_id or "").strip()[:255] or None,
        created_by=payload.created_by or user_id or "api",
        created_at=now,
        updated_at=now,
        location=_coords(payload.latitude, payload.longitude),
    )
    try:
        db.add(t)
        db.flush()
        if payload.photos is not None:
            sync_photos(db, t.id, None, payload.photos, default_user_id="api")
        if payload.reviews is not None:
            sync_reviews(db, t.id, payload.reviews)
            db.flush()
            recalc_toilet_rating(db, t.id)
        _apply_score_overrides(t, payload)
        if payload.verification_status is not None:
            t.verification_status = payload.verification_status
        awarded_points = 0
        if user_id and t.created_by == user_id:
            province_code, province_name = resolve_province(
                db, t.address, payload.latitude, payload.longitude)
            event, created = record_contribution(
                db,
                user_id=user_id,
                action=ACTION_TOILET_ADDED,
                toilet_id=t.id,
                province_code=province_code,
                province_name=province_name,
            )
            if created:
                awarded_points = event.points
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "trùng đánh giá: user_id đã đánh giá toilet này")
    invalidate_nearby_cache()
    # Đồng bộ ES chạy nền sau khi trả response (fail-soft, no-op nếu chưa
    # cấu hình) — không bắt request chờ mạng tới OpenSearch.
    doc = _index_doc(t, payload.latitude, payload.longitude)
    if background is not None:
        background.add_task(elastic_service.index_doc, doc)
    else:
        elastic_service.index_doc(doc)
    body = _manage_response(db, t)
    if awarded_points and user_id:
        summary = get_gamification_summary(db, user_id)
        body["gamification"] = {
            "action": ACTION_TOILET_ADDED,
            "points_awarded": awarded_points,
            **summary,
        }
    return JSONResponse(status_code=201, content=body)


# API thêm toilet: không yêu cầu đăng nhập. Nếu có Bearer token hợp lệ thì
# vẫn ghi created_by theo user đó (app gửi kèm token); không có thì dùng
# created_by trong body hoặc "api".
@router.post("", status_code=201)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
def create_toilet(request: Request, payload: ToiletCreateRequest, background: BackgroundTasks,
                  user_id: str | None = Depends(get_optional_user),
                  db: Session = Depends(get_db)):
    return _do_create(payload, user_id, db, background)


@router.post("/", status_code=201, include_in_schema=False)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
def create_toilet_slash(request: Request, payload: ToiletCreateRequest, background: BackgroundTasks,
                        user_id: str | None = Depends(get_optional_user),
                        db: Session = Depends(get_db)):
    return _do_create(payload, user_id, db, background)


# API cập nhật toilet (không cần đăng nhập): partial update — field không gửi
# giữ nguyên; photos/reviews gửi lên là danh sách cuối cùng (xem toilet_sync).
@router.api_route("/{toilet_id}", methods=["PUT", "PATCH"])
@limiter.limit("30/minute")
def update_toilet(request: Request, toilet_id: str, payload: ToiletUpdateRequest,
                  background: BackgroundTasks,
                  db: Session = Depends(get_db)):
    t = _toilet_or_404(db, toilet_id)
    fields = payload.model_fields_set
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    try:
        if "name" in fields:
            t.name = (payload.name or "").strip()[:255] or None
        if "address" in fields:
            t.address = payload.address
        if "ward" in fields:
            t.ward = (payload.ward or "").strip()[:255] or None
        if "landmarks" in fields:
            t.landmarks = (payload.landmarks or "").strip()[:2000] or None
        if "content" in fields:
            t.content = payload.content
        if "type" in fields:
            t.toilet_type = _enum_value(payload.type)
        if "gender" in fields:
            t.gender = _enum_value(payload.gender)
        if "is_free" in fields:
            t.is_free = payload.is_free
        if "has_parking" in fields:
            t.has_parking = payload.has_parking
        if "is_open_24h" in fields:
            t.is_open_24h = payload.is_open_24h
        if "features" in fields:
            _apply_features(t, payload.features)
        if "opening_hours" in fields:
            oh = (payload.opening_hours or "").strip()[:100] or None
            t.opening_hours = oh
            pt, pc = parse_opening_hours(oh) if oh else (None, None)
            if "opening_time" not in fields:
                t.opening_time = pt
            if "closing_time" not in fields:
                t.closing_time = pc
        if "opening_time" in fields:
            t.opening_time = payload.opening_time
        if "closing_time" in fields:
            t.closing_time = payload.closing_time
        if "source" in fields:
            t.source = payload.source.strip()[:50]
        if "source_id" in fields:
            t.source_id = (payload.source_id or "").strip()[:255] or None
        if "status" in fields:
            t.status = payload.status
        if "latitude" in fields:  # validator đảm bảo có đủ cả cặp lat/lng
            t.location = _coords(payload.latitude, payload.longitude)
        if payload.photos is not None:
            sync_photos(db, t.id, None, payload.photos, default_user_id="api")
        if payload.reviews is not None:
            sync_reviews(db, t.id, payload.reviews)
            db.flush()
            recalc_toilet_rating(db, t.id)
        _apply_score_overrides(t, payload)
        if payload.verification_status is not None:
            t.verification_status = payload.verification_status
        t.updated_at = now
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "trùng đánh giá: user_id đã đánh giá toilet này")
    invalidate_nearby_cache()
    if background is not None:
        background.add_task(elastic_service.reindex_toilet, str(t.id))
    else:
        elastic_service.reindex_toilet(str(t.id))
    return _manage_response(db, t)


# API xoá toilet (không cần đăng nhập): xoá toilet + toàn bộ ảnh, đánh giá
# và báo cáo gắn với nó.
@router.delete("/{toilet_id}")
@limiter.limit("30/minute")
def delete_toilet(request: Request, toilet_id: str, background: BackgroundTasks,
                  db: Session = Depends(get_db)):
    t = _toilet_or_404(db, toilet_id)
    tid = t.id
    photos = db.execute(delete(ToiletPhoto).where(ToiletPhoto.toilet_id == tid))
    reviews = db.execute(delete(Review).where(Review.toilet_id == tid))
    reports = db.execute(delete(Report).where(Report.toilet_id == tid))
    db.execute(delete(ContributionEvent).where(ContributionEvent.toilet_id == tid))
    db.execute(delete(ToiletVerification).where(ToiletVerification.toilet_id == tid))
    db.delete(t)
    db.commit()
    invalidate_nearby_cache()
    if background is not None:
        background.add_task(elastic_service.delete_doc, str(tid))
    else:
        elastic_service.delete_doc(str(tid))
    return {
        "ok": True,
        "id": str(tid),
        "deleted": {
            "photos": max(photos.rowcount or 0, 0),
            "reviews": max(reviews.rowcount or 0, 0),
            "reports": max(reports.rowcount or 0, 0),
        },
    }
