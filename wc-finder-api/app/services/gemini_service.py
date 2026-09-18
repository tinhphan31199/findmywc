"""Gemini AI WC scan (specgemini.md).

BE gọi Gemini (google_search grounding) để tìm WC theo vị trí user chọn.
FE gọi POST /toilets/ai-scan với location text + lat/lng optional.
"""
import json
import logging
import os
import re

from app.core.config import get_settings

log = logging.getLogger(__name__)

PROMPT_TEMPLATE = """Hãy tìm danh sách các nhà vệ sinh công cộng (WC) đang hoạt động tại khu vực: {location}.
Với mỗi địa điểm, hãy trả về các thông tin sau dưới dạng cấu trúc rõ ràng:
- Tên địa điểm / Nhà vệ sinh
- Địa chỉ chính xác
- Toạ độ GPS (bắt buộc: số thập phân [latitude, longitude], hệ WGS84)
- Giờ mở cửa (nếu có)
- Mô tả ngắn / Điểm cần lưu ý (miễn phí, nằm trong công viên, cây xăng, v.v.)

QUAN TRỌNG:
- Chỉ tìm WC NẰM TRONG hoặc RẤT GẦN khu vực đã nêu (ưu tiên bán kính ~5km quanh vị trí/tọa độ trong câu hỏi).
  KHÔNG trả về WC ở quận/huyện khác xa, KHÔNG trả về địa danh nổi tiếng sai khu vực.
  Nếu tọa độ trong câu hỏi đã cho, mọi kết quả phải gần tọa độ đó.
- Chỉ trả về JSON thuần, không markdown, không giải thích thêm.
- MỖI địa điểm BẮT BUỘC có "coordinates" là mảng 2 số [latitude, longitude].
  Hãy tra cứu/xác định tọa độ thực của từng địa điểm (VD từ Google Maps).
  Địa điểm nào không xác định được tọa độ thì LOẠI KHỎI danh sách.
- latitude trong [-90, 90], longitude trong [-180, 180].
Định dạng chính xác:
{{"toilets": [{{"name": "...", "address": "...", "coordinates": [10.7769, 106.7009], "opening_hours": "...", "description": "..."}}]}}
Nếu không tìm thấy, trả về {{"toilets": []}}.
Tối đa {limit} kết quả."""

DESCRIBE_TEMPLATE = """Mô tả ngắn (2-4 câu, tiếng Việt) về nhà vệ sinh tại: {place}.
Yêu cầu:
- Nêu rõ địa điểm này là gì, nằm ở đâu (địa chỉ/khu vực {location}), có gì đáng chú ý cho người cần dùng WC (miễn phí/có phí nếu biết, giờ mở cửa, tiện ích).
- Chỉ trả về đoạn mô tả thuần, không markdown, không tiêu đề, không giải thích thêm.
- Nếu không có thông tin gì, trả về đúng chuỗi: KHONG_TIM_THAY"""

IMAGES_TEMPLATE = """Tìm tối đa {limit} URL ảnh trực tiếp liên quan tới địa điểm: {place}.
Yêu cầu:
- URL phải là link file ảnh trực tiếp (mở link là thấy ảnh ngay, đuôi .jpg/.jpeg/.png/.webp), ưu tiên ảnh chụp bên ngoài / mặt tiền / khu vực xung quanh địa điểm giúp người dùng dễ nhận biết.
- Chỉ trả về JSON thuần, không markdown, không giải thích thêm.
- Định dạng chính xác: {{"images": ["https://...", "https://..."]}}
- Nếu không tìm được ảnh nào, trả về {{"images": []}}."""

_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)

# Model dự phòng mặc định khi model chính hết quota / lỗi.
# Có thể override qua env GEMINI_FALLBACK_MODELS="model-a,model-b".
# LƯU Ý: chỉ dùng model có thật trên API v1beta (kiểm tra bằng
# Client.models.list()). gemini-3.0-flash / gemini-3.1-flash KHÔNG tồn tại
# -> 404 NOT_FOUND. Đã verify 2026-09-17: gemini-2.5-flash OK với
# google_search grounding; gemini-2.5-pro / gemini-2.5-flash-lite đã
# deprecated với user mới (dùng 3.1-pro-preview / 3.5-flash-lite thay thế).
DEFAULT_FALLBACK_MODELS: list[str] = [
    "gemini-2.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.7-flash",
    "gemini-3.8-flash",
    "gemini-3-flash-preview",
    "gemini-flash-latest",
]

_QUOTA_HINTS = (
    "429",
    "resource_exhausted",
    "quota",
    "rate limit",
    "rate_limit",
    "too many requests",
    "overloaded",
    "unavailable",
    "503",
    "500",
)


def _get_candidate_models(primary: str, extra: str | None = None) -> list[str]:
    """Gộp model chính + fallback, khử trùng, giữ thứ tự."""
    candidates: list[str] = []
    for m in [primary, *(extra or "").split(","), *DEFAULT_FALLBACK_MODELS]:
        m = (m or "").strip()
        if m and m not in candidates:
            candidates.append(m)
    return candidates


def _is_not_found_error(e: Exception) -> bool:
    """Nhận diện lỗi model không tồn tại / không hỗ trợ generateContent (404)."""
    msg = f"{type(e).__name__}: {e}".lower()
    return "404" in msg or "not_found" in msg or "not found" in msg


def _is_quota_error(e: Exception) -> bool:
    """Nhận diện lỗi hết quota / rate-limit / quá tải để xoay vòng."""
    status = getattr(e, "status_code", None) or getattr(e, "code", None)
    if status in (429, 500, 502, 503):
        return True
    msg = f"{type(e).__name__}: {e}".lower()
    return any(h in msg for h in _QUOTA_HINTS)


def _extract_json(text: str) -> dict:
    """Bóc JSON từ response text (chịu được ```json fences)."""
    t = (text or "").strip()
    if not t:
        return {"toilets": []}
    m = _FENCE_RE.search(t)
    if m:
        t = m.group(1).strip()
    # Cắt từ { đầu tiên đến } cuối cùng để bỏ lời dẫn thừa.
    start, end = t.find("{"), t.rfind("}")
    if start != -1 and end != -1 and end > start:
        t = t[start:end + 1]
    try:
        data = json.loads(t)
        return data if isinstance(data, dict) else {"toilets": []}
    except json.JSONDecodeError:
        return {"toilets": [], "_raw": text}


def _normalize_items(data: dict, limit: int) -> list[dict]:
    raw = data.get("toilets") if isinstance(data, dict) else None
    if not isinstance(raw, list):
        return []
    items: list[dict] = []
    for it in raw[:limit]:
        if not isinstance(it, dict):
            continue
        # Chuẩn hoá tọa độ ngay từ đầu về [lat, lng] hoặc None để
        # các bước sau (fill thiếu, persist, FE) dùng thống nhất.
        coords = _parse_coordinates(it.get("coordinates"))
        items.append({
            "name": it.get("name"),
            "address": it.get("address"),
            "opening_hours": it.get("opening_hours"),
            "description": it.get("description"),
            "coordinates": [coords[0], coords[1]] if coords else None,
        })
    return items


# Số item thiếu tọa độ được phép tra cứu bù qua Nominatim mỗi lần scan.
# Giới hạn để không vượt policy 1 req/s và không kéo dài request.
MAX_COORD_FILL = 5


def _fill_missing_coordinates(items: list[dict], location: str,
                               max_fill: int = MAX_COORD_FILL,
                               req_id: str = "-") -> int:
    """Điền tọa độ cho item thiếu bằng Nominatim (fail-soft).

    Query theo "tên, địa chỉ", rớt xuống chỉ "địa chỉ". Mutate items tại chỗ.
    Trả về số item đã điền được. Không raise khi mạng/Nominatim lỗi.
    """
    missing = [it for it in items if it.get("coordinates") is None]
    if not missing:
        return 0
    try:
        from app.workers.province_sync import geocode_place
    except Exception as e:
        log.warning("_fill_missing_coordinates: không load được geocoder (%s)", e)
        return 0

    filled = 0
    for it in missing[:max_fill]:
        name = (it.get("name") or "").strip()
        addr = (it.get("address") or "").strip()
        queries = []
        if name and addr:
            queries.append(f"{name}, {addr}")
        if addr:
            queries.append(addr)
        elif name:
            queries.append(f"{name}, {location}")
        for q in queries:
            try:
                lat, lng = geocode_place(q)
            except Exception as e:
                log.warning("_fill_missing_coordinates: lỗi geocode %r (%s)", q, e)
                continue
            if lat is None or lng is None:
                continue
            if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                continue
            it["coordinates"] = [lat, lng]
            filled += 1
            break
    if filled:
        log.info("_fill_missing_coordinates req_id=%s: điền được %d/%d item thiếu tọa độ",
                 req_id, filled, len(missing))
    elif missing:
        log.info("_fill_missing_coordinates req_id=%s: %d item thiếu tọa độ, điền được 0",
                 req_id, len(missing))
    return filled


def _parse_coordinates(value) -> tuple[float, float] | None:
    """Trích (lat, lng) từ JSON Gemini. Chấp nhận [lat,lng] / [lng,lat] / dict / "lat,lng".

    Heuristic cho list 2 số: nếu số đầu trong [-90,90] và số sau trong
    [-180,180] thì hiểu là [lat, lng]; ngược lại thử đảo thứ tự.
    """
    lat = lng = None
    if isinstance(value, (list, tuple)) and len(value) >= 2:
        try:
            a, b = float(value[0]), float(value[1])
        except (TypeError, ValueError):
            return None
        if -90 <= a <= 90 and -180 <= b <= 180:
            lat, lng = a, b
        elif -90 <= b <= 90 and -180 <= a <= 180:
            lat, lng = b, a
        else:
            return None
    elif isinstance(value, dict):
        try:
            lat = float(value.get("latitude", value.get("lat")))
            lng = float(value.get("longitude", value.get("lng", value.get("lon"))))
        except (TypeError, ValueError):
            return None
    elif isinstance(value, str):
        parts = re.split(r"[;,\s]+", value.strip())
        if len(parts) >= 2:
            try:
                return _parse_coordinates([parts[0], parts[1]])
            except Exception:
                return None
        return None
    else:
        return None
    if lat is None or lng is None:
        return None
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return None
    return (lat, lng)


# Bán kính (m) coi là trùng khi đã có toilet trong DB gần đó.
DEDUP_RADIUS_M = 50

# Item Gemini cách vị trí user yêu cầu quá xa thì loại (Gemini hay trả
# địa danh nổi tiếng sai quận, VD quét An Hội Đông lại trả Q1).
MAX_SCAN_DISTANCE_M = 10_000


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Khoảng cách great-circle (m) giữa 2 điểm WGS84."""
    import math
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _filter_by_distance(items: list[dict], latitude: float | None,
                        longitude: float | None,
                        max_m: int = MAX_SCAN_DISTANCE_M,
                        req_id: str = "-") -> int:
    """Loại item cách (latitude, longitude) quá `max_m`. Trả về số item bị loại.

    Không có lat/lng yêu cầu -> không lọc. Item thiếu tọa độ giữ lại để
    bước sau xử lý (không tính là xa).
    """
    if latitude is None or longitude is None:
        return 0
    kept: list[dict] = []
    dropped = 0
    for it in items:
        coords = _parse_coordinates(it.get("coordinates"))
        if coords is None:
            kept.append(it)
            continue
        d = _haversine_m(latitude, longitude, coords[0], coords[1])
        if d <= max_m:
            kept.append(it)
        else:
            dropped += 1
            log.warning("scan_toilets req_id=%s: loại %r@%r cách %.0fm (>%dm)",
                        req_id, it.get("name"), it.get("address"), d, max_m)
    if dropped:
        items[:] = kept
    # Sắp xếp gần -> xa khi có tọa độ yêu cầu, để FE hiện kết quả gần nhất trước.
    if latitude is not None and longitude is not None and len(items) > 1:
        def _dist(it: dict) -> float:
            c = _parse_coordinates(it.get("coordinates"))
            return _haversine_m(latitude, longitude, c[0], c[1]) if c else float("inf")
        items.sort(key=_dist)
    return dropped


def persist_scanned_toilets(db, items: list[dict], req_id: str = "-") -> dict:
    """Lưu kết quả Gemini vào bảng toilets. Best-effort: lỗi DB không raise.

    - Bỏ qua item thiếu/không hợp lệ tọa độ (cột location NOT NULL).
    - Bỏ qua item đã tồn tại trong vòng DEDUP_RADIUS_M (gắn lại id cũ).
    - Ghi source="AI", verification_status="UNVERIFIED", status="ACTIVE".
    - Mutate từng item: gắn thêm "id" (uuid string) khi lưu hoặc trùng.
    Trả về {"saved", "skipped"}.
    """
    from sqlalchemy import func

    saved, skipped = 0, 0
    if db is None or not items:
        return {"saved": 0, "skipped": 0}

    try:
        from app.models.toilet import Toilet
        from app.repositories.toilet_repository import search_nearby
    except Exception as e:
        log.warning("persist_scanned_toilets: bỏ qua lưu DB (%s)", e)
        return {"saved": 0, "skipped": len(items)}

    to_add: list = []
    for it in items:
        coords = _parse_coordinates(it.get("coordinates"))
        if coords is None:
            skipped += 1
            continue
        lat, lng = coords
        # Chuẩn hoá để trả về cho FE luôn ở dạng [lat, lng].
        it["coordinates"] = [lat, lng]
        try:
            dup = search_nearby(db, lat, lng, DEDUP_RADIUS_M, 1)
        except Exception as e:
            log.warning("persist_scanned_toilets: lỗi check trùng (%s)", e)
            dup = []
        if dup:
            it["id"] = str(dup[0].get("id"))
            skipped += 1
            continue
        t = Toilet(
            name=(it.get("name") or "WC (AI)")[:255],
            address=it.get("address"),
            opening_hours=it.get("opening_hours"),
            content=it.get("description"),
            source="AI",
            verification_status="UNVERIFIED",
            status="ACTIVE",
            location=func.ST_GeogFromText(f"POINT({lng} {lat})"),
        )
        to_add.append((t, it))

    if not to_add:
        log.info("persist_scanned_toilets req_id=%s: saved=0 skipped=%s (toàn trùng/thiếu tọa độ)",
                 req_id, skipped)
        return {"saved": 0, "skipped": skipped}

    try:
        for t, _ in to_add:
            db.add(t)
        db.commit()
        for t, it in to_add:
            db.refresh(t)
            it["id"] = str(t.id)
            saved += 1
    except Exception as e:
        try:
            db.rollback()
        except Exception:
            pass
        log.warning("persist_scanned_toilets req_id=%s: lưu DB thất bại (%s)", req_id, e)
        return {"saved": 0, "skipped": len(items)}
    log.info("persist_scanned_toilets req_id=%s: saved=%d skipped=%d (dedup_radius=%dm)",
             req_id, saved, skipped, DEDUP_RADIUS_M)
    return {"saved": saved, "skipped": skipped}


def _generate_text(prompt: str, *, use_search: bool = True) -> tuple[str, str]:
    """Gọi Gemini với xoay vòng model, trả về (text, used_model).

    Raises RuntimeError khi thiếu key / lỗi tất cả model.
    """
    settings = get_settings()
    api_key = settings.GEMINI_API_KEY or os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY chưa được cấu hình")

    try:
        from google import genai
        from google.genai import types
    except ImportError as e:
        raise RuntimeError(f"Chưa cài google-genai: {e}")

    client = genai.Client(api_key=api_key)
    # Dùng typed Tool theo đúng google-genai SDK (dict cũng coerce được
    # nhưng typed an toàn hơn khi upgrade SDK).
    tools = [types.Tool(google_search=types.GoogleSearch())] if use_search else []
    # Chỉ dùng google_search grounding, không dùng function calling
    # -> tắt AFC để khỏi log "AFC is enabled..." + warning
    # "Direct use of AFC in Models.generate_content is not recommended".
    afc_off = types.AutomaticFunctionCallingConfig(disable=True)
    config = types.GenerateContentConfig(
        tools=tools or None,
        temperature=0.2,
        automatic_function_calling=afc_off,
    )
    candidates = _get_candidate_models(
        settings.GEMINI_MODEL,
        getattr(settings, "GEMINI_FALLBACK_MODELS", "") or os.getenv("GEMINI_FALLBACK_MODELS", ""),
    )

    errors: list[str] = []
    response = None
    used_model = candidates[0] if candidates else settings.GEMINI_MODEL
    for i, model in enumerate(candidates):
        try:
            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=config,
            )
            used_model = model
            if i > 0:
                log.warning("Gemini fallback OK với model %s (sau %d lỗi)", model, i)
            break
        except Exception as e:
            errors.append(f"{model}: {e}")
            is_last = i == len(candidates) - 1
            if not is_last:
                log.warning("Gemini model %s lỗi (%s), thử model tiếp theo %s",
                            model, e, candidates[i + 1])
                continue
            log.exception("Gemini failed sau khi thử %d model", len(candidates))
            raise RuntimeError(
                f"Lỗi khi truy vấn Gemini (đã thử {len(candidates)} model): "
                + " | ".join(errors)
            )
    return (getattr(response, "text", "") or ""), used_model


NOT_FOUND_MARKER = "KHONG_TIM_THAY"


def describe_toilet(name: str | None, address: str | None,
                    latitude: float | None, longitude: float | None,
                    extra: str | None = None) -> str | None:
    """Tạo mô tả Tổng quan cho 1 toilet theo tên + tọa độ.

    Trả về đoạn mô tả (đã strip) hoặc None khi Gemini không có thông tin.
    Raises RuntimeError khi thiếu key / Gemini lỗi.
    """
    bits = [b for b in [name, address] if b]
    place = ", ".join(bits) if bits else "nhà vệ sinh công cộng"
    if latitude is not None and longitude is not None:
        place += f" (tọa độ {latitude},{longitude})"
    location = address or (
        f"tọa độ {latitude},{longitude}" if latitude is not None and longitude is not None else "Việt Nam")
    prompt = DESCRIBE_TEMPLATE.format(place=place, location=location)
    if extra:
        prompt += f"\nThông tin thêm đã biết: {extra}"
    text, _ = _generate_text(prompt)
    # Bóc fence nếu có, bỏ lời dẫn thừa.
    t = (text or "").strip()
    m = _FENCE_RE.search(t)
    if m:
        t = m.group(1).strip()
    if not t or NOT_FOUND_MARKER in t.upper().replace(" ", "_"):
        return None
    return t


# Hậu tố file ảnh được chấp nhận khi Gemini trả URL (cho phép query string).
_IMAGE_EXT_RE = re.compile(r"\.(jpe?g|png|webp|gif)(\?.*)?$", re.IGNORECASE)


def fetch_place_images(name: str | None, address: str | None,
                       latitude: float | None, longitude: float | None,
                       limit: int = 5) -> list[str]:
    """Tìm URL ảnh liên quan tới địa điểm bằng Gemini (google_search grounding).

    Trả về danh sách URL ảnh trực tiếp đã validate (tối đa `limit`), rỗng
    khi Gemini không tìm được. Raises RuntimeError khi thiếu key / Gemini lỗi.
    """
    bits = [b for b in [name, address] if b]
    place = ", ".join(bits) if bits else "nhà vệ sinh công cộng"
    if latitude is not None and longitude is not None:
        place += f" (tọa độ {latitude},{longitude})"
    prompt = IMAGES_TEMPLATE.format(place=place, limit=limit)
    text, _ = _generate_text(prompt)
    data = _extract_json(text)
    raw = data.get("images") if isinstance(data, dict) else None
    if not isinstance(raw, list):
        return []
    urls: list[str] = []
    seen: set[str] = set()
    for u in raw:
        if not isinstance(u, str):
            continue
        u = u.strip()
        if not u or u in seen:
            continue
        if len(u) > 2000:
            continue
        if not u.startswith(("http://", "https://")):
            continue
        if not _IMAGE_EXT_RE.search(u):
            continue
        seen.add(u)
        urls.append(u)
        if len(urls) >= limit:
            break
    return urls


def scan_toilets(location: str, latitude: float | None = None,
                 longitude: float | None = None, limit: int = 10,
                 db=None, auto_save: bool = True, req_id: str = "-") -> dict:
    """Gọi Gemini, trả về {"location", "model", "items", "total",
    "saved", "skipped", "geocoded", "raw_text"}.

    Item thiếu tọa độ được tra cứu bù qua Nominatim (tối đa MAX_COORD_FILL,
    fail-soft) trước khi lưu DB, để FE luôn bấm focus được.

    Nếu truyền db (SQLAlchemy Session) và auto_save=True thì kết quả JSON
    sẽ tự lưu vào bảng toilets (best-effort, lỗi DB không làm fail request).
    Raises:
        RuntimeError: thiếu GEMINI_API_KEY hoặc Gemini lỗi.
    """
    settings = get_settings()
    api_key = settings.GEMINI_API_KEY or os.getenv("GEMINI_API_KEY")
    if not api_key:
        log.warning("scan_toilets req_id=%s: thiếu GEMINI_API_KEY (location=%r)", req_id, location)
        raise RuntimeError("GEMINI_API_KEY chưa được cấu hình")

    import time as _time
    t0 = _time.perf_counter()
    loc = location.strip()
    if latitude is not None and longitude is not None:
        loc = f"{loc} (tọa độ {latitude},{longitude})"

    try:
        from google import genai
        from google.genai import types
    except ImportError as e:
        raise RuntimeError(f"Chưa cài google-genai: {e}")

    client = genai.Client(api_key=api_key)
    config = types.GenerateContentConfig(
        tools=[types.Tool(google_search=types.GoogleSearch())],
        temperature=0.2,
        # Không dùng function calling -> tắt AFC để khỏi log/warning.
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
    )
    prompt = PROMPT_TEMPLATE.format(location=loc, limit=limit)
    candidates = _get_candidate_models(
        settings.GEMINI_MODEL,
        getattr(settings, "GEMINI_FALLBACK_MODELS", "") or os.getenv("GEMINI_FALLBACK_MODELS", ""),
    )
    log.info("scan_toilets START req_id=%s location=%r lat=%s lng=%s limit=%s models=%s prompt_len=%d",
             req_id, location, latitude, longitude, limit, candidates, len(prompt))

    errors: list[str] = []
    response = None
    used_model = candidates[0] if candidates else settings.GEMINI_MODEL
    t_gemini = _time.perf_counter()
    for i, model in enumerate(candidates):
        try:
            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=config,
            )
            used_model = model
            if i > 0:
                log.warning("Gemini ai-scan req_id=%s fallback OK với model %s (sau %d lỗi)",
                            req_id, model, i)
            break
        except Exception as e:
            errors.append(f"{model}: {e}")
            # Model cuối trong vòng xoay mà vẫn lỗi -> thoát vòng, raise bên dưới.
            is_last = i == len(candidates) - 1
            if _is_not_found_error(e) and not is_last:
                log.warning("Gemini ai-scan req_id=%s model %s không tồn tại/không hỗ trợ (%s), xoay sang %s",
                            req_id, model, e, candidates[i + 1])
                continue
            if _is_quota_error(e) and not is_last:
                log.warning("Gemini ai-scan req_id=%s model %s hết quota/quá tải (%s), xoay sang %s",
                            req_id, model, e, candidates[i + 1])
                continue
            if not is_last:
                log.warning("Gemini ai-scan req_id=%s model %s lỗi (%s), thử model tiếp theo %s",
                            req_id, model, e, candidates[i + 1])
                continue
            log.exception("Gemini ai-scan req_id=%s failed for %r sau khi thử %d model",
                          req_id, location, len(candidates))
            raise RuntimeError(
                f"Lỗi khi truy vấn Gemini (đã thử {len(candidates)} model): "
                + " | ".join(errors)
            )
    gemini_ms = (_time.perf_counter() - t_gemini) * 1000

    text = getattr(response, "text", "") or ""
    data = _extract_json(text)
    items = _normalize_items(data, limit)
    n_no_coord = sum(1 for it in items if it.get("coordinates") is None)
    log.info("scan_toilets GEMINI req_id=%s model=%s %.1fms raw_len=%d parsed=%d thiếu_tọa_độ=%d raw_preview=%r",
             req_id, used_model, gemini_ms, len(text), len(items), n_no_coord, text[:500])
    t_geo = _time.perf_counter()
    geocoded = _fill_missing_coordinates(items, location, req_id=req_id)
    geo_ms = (_time.perf_counter() - t_geo) * 1000
    n_dropped_far = _filter_by_distance(items, latitude, longitude, req_id=req_id)
    saved, skipped = 0, 0
    t_db = _time.perf_counter()
    if db is not None and auto_save:
        try:
            stat = persist_scanned_toilets(db, items, req_id=req_id)
            saved, skipped = stat["saved"], stat["skipped"]
        except Exception as e:
            log.warning("scan_toilets req_id=%s auto-save toilets thất bại (%s)", req_id, e)
    db_ms = (_time.perf_counter() - t_db) * 1000
    total_ms = (_time.perf_counter() - t0) * 1000
    items_preview = "; ".join(
        f"{it.get('name')!r}@{it.get('address')!r}{it.get('coordinates')}"
        for it in items[:10]
    )[:2000]
    log.info("scan_toilets DONE req_id=%s model=%s total=%d saved=%d skipped=%d geocoded=%d dropped_far=%d "
             "gemini=%.1fms geocode=%.1fms db=%.1fms total=%.1fms items=[%s]",
             req_id, used_model, len(items), saved, skipped, geocoded, n_dropped_far,
             gemini_ms, geo_ms, db_ms, total_ms, items_preview)
    return {
        "location": location,
        "model": used_model,
        "items": items,
        "total": len(items),
        "saved": saved,
        "skipped": skipped,
        "geocoded": geocoded,
        "dropped_far": n_dropped_far,
        "raw_text": text,
    }
