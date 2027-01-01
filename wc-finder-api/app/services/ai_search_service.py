"""Re-validate tiêu chí AI Search trước khi chạm DB (SPEC §4).

Payload tới đây là JSON do Gemini Nano trên thiết bị sinh ra, tức là dữ liệu
không tin cậy: bán kính ngoài khoảng, enum sai, từ khoá facility không có cột lọc
tương ứng, đôi khi model vẫn cố thêm tọa độ. Hàm dưới đây thuần tuý (không DB,
không HTTP) để unit test được và để luồng /ai-search chỉ khác /nearby ở bước
chuẩn hoá này.
"""

from app.schemas.toilet import AiSearchCriteria, AiSearchLocation, ToiletType

RADIUS_MIN = 100
RADIUS_MAX = 10_000
RADIUS_DEFAULT = 2_000
SORTS = ("distance", "smart", "rating")
DEFAULT_SORT = "smart"
MAX_FACILITIES = 6
MAX_QUERY = 100

# Token -> bộ lọc boolean đang có sẵn của /nearby.
_FILTER_KEYWORDS = {
    "free": "free_only",
    "mien phi": "free_only",
    "miễn phí": "free_only",
    "khong mat phi": "free_only",
    "không mất phí": "free_only",
    "mo cua": "open_now",
    "mở cửa": "open_now",
    "open": "open_now",
    "open now": "open_now",
    "dang mo": "open_now",
    "đang mở": "open_now",
    "wheelchair": "wheelchair",
    "xe lan": "wheelchair",
    "xe lăn": "wheelchair",
    "khuyet tat": "wheelchair",
    "khuyết tật": "wheelchair",
}

# Token -> toilet_type; chỉ áp dụng khi model chưa nêu toiletType rõ ràng.
_TYPE_KEYWORDS = {
    "cong cong": "PUBLIC",
    "công cộng": "PUBLIC",
    "public": "PUBLIC",
    "nha ve sinh cong cong": "PUBLIC",
    "nhà vệ sinh công cộng": "PUBLIC",
    "park": "PARK",
    "cong vien": "PARK",
    "công viên": "PARK",
    "gas": "GAS_STATION",
    "gas station": "GAS_STATION",
    "tram xang": "GAS_STATION",
    "trạm xăng": "GAS_STATION",
    "xang": "GAS_STATION",
    "xăng": "GAS_STATION",
    "mall": "MALL",
    "tttm": "MALL",
    "trung tam thuong mai": "MALL",
    "trung tâm thương mại": "MALL",
    "sieu thi": "CONVENIENCE_STORE",
    "siêu thị": "CONVENIENCE_STORE",
    "tap hoa": "CONVENIENCE_STORE",
    "tạp hoá": "CONVENIENCE_STORE",
    "cafe": "CAFE",
    "ca phe": "CAFE",
    "cà phê": "CAFE",
    "nha hang": "RESTAURANT",
    "nhà hàng": "RESTAURANT",
    "quan an": "RESTAURANT",
    "quán ăn": "RESTAURANT",
    "benh vien": "HOSPITAL",
    "bệnh viện": "HOSPITAL",
    "san bay": "TRANSPORT",
    "sân bay": "TRANSPORT",
    "ben xe": "TRANSPORT",
    "bến xe": "TRANSPORT",
    "ga tau": "TRANSPORT",
    "ga tàu": "TRANSPORT",
}

_ALLOWED_TYPES = {t.value for t in ToiletType}
_FILTER_FIELDS = ("free_only", "open_now", "wheelchair")


def _clean_token(value: str) -> str:
    """Chuẩn hoá từ khoá so khớp: lowercase, gộp khoảng trắng."""
    return " ".join(str(value).split()).lower()


def _clean_query(value: str) -> str:
    """Địa danh giữ nguyên hoa thường (Goong/ILIKE nhạy chất lượng hơn)."""
    return " ".join(str(value).split())


def resolve_search_origin(
    location: AiSearchLocation,
    current_location: AiSearchLocation | None = None,
) -> tuple[float, float]:
    """Tâm tìm ưu tiên vị trí GPS hiện tại của người dùng nếu client gửi kèm.

    Cả `location` lẫn `currentLocation` đều do client gửi từ fix định vị thật;
    model không có đường nào chạm tới tọa độ tìm kiếm.
    """
    origin = current_location or location
    return origin.latitude, origin.longitude


def normalize_criteria(criteria: AiSearchCriteria) -> tuple[dict, list[str]]:
    """Trả (kwargs cho luồng nearby, danh sách tiêu chí đã sửa/bỏ).

    kwargs luôn đủ khoá để _nearby_search chạy mà không cần check None:
    radius, sort, free_only, open_now, wheelchair, toilet_type, q.
    """
    params: dict = {"q": None, "toilet_type": None, "sort": DEFAULT_SORT}
    for field in _FILTER_FIELDS:
        params[field] = None
    ignored: list[str] = []

    if criteria.radius is None:
        params["radius"] = RADIUS_DEFAULT
    else:
        wanted = int(round(criteria.radius))
        clamped = min(RADIUS_MAX, max(RADIUS_MIN, wanted))
        if clamped != wanted:
            ignored.append("radius")
        params["radius"] = clamped

    sort = _clean_token(criteria.sort_by or "")
    if not sort:
        # Model nêu bán kính nghĩa là user hỏi "gần đây" -> ưu tiên khoảng cách.
        params["sort"] = "distance" if criteria.radius is not None else DEFAULT_SORT
    elif sort in SORTS:
        params["sort"] = sort
    else:
        params["sort"] = DEFAULT_SORT
        ignored.append("sortBy")

    # Boolean: chỉ true mới là ràng buộc; false/NULL = không lọc. Nano hay
    # điền false cho mọi key, giữ nguyên sẽ thành is_free = FALSE / wheelchair = FALSE.
    params["free_only"] = True if criteria.is_free else None
    params["open_now"] = True if criteria.open_now else None
    params["wheelchair"] = True if criteria.wheelchair else None

    raw_type = _clean_token(criteria.toilet_type or "").upper().replace(" ", "_")
    if raw_type:
        if raw_type in _ALLOWED_TYPES:
            params["toilet_type"] = raw_type
        else:
            ignored.append("toiletType")

    query = _clean_query(criteria.query or "")
    if query:
        params["q"] = query[:MAX_QUERY]

    seen: list[str] = []
    for raw in criteria.facilities[:MAX_FACILITIES]:
        token = _clean_token(raw)
        if not token or token in seen:
            continue
        seen.append(token)
        field = _FILTER_KEYWORDS.get(token)
        if field:
            params[field] = True
            continue
        mapped = _TYPE_KEYWORDS.get(token)
        if mapped:
            if params["toilet_type"] is None:
                params["toilet_type"] = mapped
            elif params["toilet_type"] != mapped:
                ignored.append(f"facilities:{token}")
            continue
        # Chưa có cột lọc cho từ này (vd "wifi", "sạch"): không đoán mò, báo về
        # để client nói rõ là tiêu chí đó chưa được áp dụng.
        ignored.append(f"facilities:{token}")
    if len(criteria.facilities) > MAX_FACILITIES:
        ignored.append("facilities")

    return params, ignored
