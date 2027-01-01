# wc-finder-api/tests/test_ai_search.py
"""Unit test re-validate tiêu chí AI Search (SPEC §4).

Không dùng TestClient: lifespan của app.main chạy alembic upgrade trên
DATABASE_URL thật, còn các assert dưới đây chỉ chạm schema/service thuần.
"""
import pytest
from pydantic import ValidationError


def _criteria(**kwargs):
    from app.schemas.toilet import AiSearchCriteria

    return AiSearchCriteria.model_validate(kwargs)


def _normalize(**kwargs):
    from app.services.ai_search_service import normalize_criteria

    return normalize_criteria(_criteria(**kwargs))


def test_schema_drops_keys_model_should_not_send():
    # Nano hay tự bịa tọa độ: schema không khai báo field nên bị bỏ, không lỗi.
    c = _criteria(
        isFree=True,
        latitude=10.7,
        longitude=106.6,
        lat=1,
        lng=1,
        radius=800,
        unknown="x",
    )
    assert c.is_free is True
    assert c.radius == 800
    assert not hasattr(c, "latitude")
    assert "latitude" not in c.model_dump()


def test_camelcase_aliases_and_populate_by_name():
    assert _criteria(isFree=True, openNow=False, sortBy="rating").is_free is True
    assert _criteria(isFree=True, openNow=False, sortBy="rating").open_now is False
    assert _criteria(sortBy="rating").sort_by == "rating"
    # FE cũng gửi snake_case được (populate_by_name).
    assert _criteria(is_free=True, sort_by="distance").is_free is True


def test_defaults_when_model_returns_empty_object():
    params, ignored = _normalize()
    assert ignored == []
    assert params == {
        "radius": 2000,
        "sort": "smart",
        "free_only": None,
        "open_now": None,
        "wheelchair": None,
        "toilet_type": None,
        "q": None,
    }


def test_radius_is_clamped_and_reported():
    assert _normalize(radius=50000)[0]["radius"] == 10_000
    assert _normalize(radius=5)[0]["radius"] == 100
    assert "radius" in _normalize(radius=50000)[1]
    assert _normalize(radius=1500) == (
        {**_normalize()[0], "radius": 1500, "sort": "distance"},
        [],
    )


def test_fractional_radius_is_rounded_instead_of_rejected():
    # Comment schema nói Nano hay trả 0.5/50000; trước đây 0.5 gây 422.
    params, ignored = _normalize(radius=500.6)
    assert params["radius"] == 501
    assert ignored == []
    params, ignored = _normalize(radius=0.4)
    assert params["radius"] == 100
    assert ignored == ["radius"]


def test_invalid_sort_falls_back_and_is_reported():
    params, ignored = _normalize(sortBy="closest")
    assert params["sort"] == "smart"
    assert ignored == ["sortBy"]
    assert _normalize(sortBy="DISTANCE")[0]["sort"] == "distance"


def test_booleans_only_accept_truthy_values():
    # Nano hay điền false cho mọi boolean; false nghĩa là không yêu cầu,
    # không được biến thành bộ lọc loại trừ (is_free = FALSE).
    params, ignored = _normalize(isFree=False, openNow=True, wheelchair=False)
    assert params["free_only"] is None
    assert params["open_now"] is True
    assert params["wheelchair"] is None
    assert ignored == []
    assert _normalize(isFree=True)[0]["free_only"] is True


def test_unknown_toilet_type_is_dropped():
    params, ignored = _normalize(toiletType="CASTLE")
    assert params["toilet_type"] is None
    assert ignored == ["toiletType"]
    assert _normalize(toiletType="park")[0]["toilet_type"] == "PARK"


def test_facility_tokens_map_to_real_filters():
    params, ignored = _normalize(facilities=["miễn phí", "đang mở", "xe lăn"])
    assert params["free_only"] is True
    assert params["open_now"] is True
    assert params["wheelchair"] is True
    assert ignored == []


def test_facility_tokens_can_supply_toilet_type():
    params, ignored = _normalize(facilities=["Công Viên"])
    assert params["toilet_type"] == "PARK"
    assert ignored == []
    # Đã có toiletType rõ ràng thì token loại không ghi đè.
    params, ignored = _normalize(toiletType="HOSPITAL", facilities=["công viên"])
    assert params["toilet_type"] == "HOSPITAL"
    assert ignored == ["facilities:công viên"]


def test_cong_cong_facility_maps_to_public_type():
    params, ignored = _normalize(facilities=["công cộng"])
    assert params["toilet_type"] == "PUBLIC"
    assert ignored == []
    params, ignored = _normalize(toiletType="PUBLIC", facilities=["cong cong"])
    assert params["toilet_type"] == "PUBLIC"
    assert ignored == []


def test_unmappable_facility_is_reported_not_guessed():
    params, ignored = _normalize(facilities=["wifi", " sạch ", "wifi"])
    # Không có cột lọc cho "wifi"/"sạch" -> báo về client, không đoán loại WC.
    assert ignored == ["facilities:wifi", "facilities:sạch"]
    assert params["toilet_type"] is None


def test_facility_string_and_overflow():
    params, ignored = _normalize(facilities="free")
    assert params["free_only"] is True
    assert ignored == []
    many = [f"token{i}" for i in range(10)]
    params, ignored = _normalize(facilities=many)
    assert len([i for i in ignored if i.startswith("facilities:")]) == 6
    assert "facilities" in ignored


def test_query_is_trimmed_and_capped():
    params, _ = _normalize(query="  Chợ   Bến Thành \n Quận 1 ")
    assert params["q"] == "Chợ Bến Thành Quận 1"
    assert len(_normalize(query="x" * 200)[0]["q"]) == 100


def test_non_scalar_values_do_not_crash_parse():
    c = _criteria(facilities={"a": 1}, toiletType=["PARK"], query=123, sortBy=None)
    assert c.facilities == []
    assert c.toilet_type is None
    assert c.query == "123"


def test_location_bounds_are_enforced():
    from app.schemas.toilet import AiSearchRequest

    AiSearchRequest.model_validate(
        {"criteria": {"isFree": True}, "location": {"latitude": 10.77, "longitude": 106.7}}
    )
    for lat, lng in ((200, 106.7), (10.77, 500), (-91, 0)):
        with pytest.raises(ValidationError):
            AiSearchRequest.model_validate(
                {"criteria": {}, "location": {"latitude": lat, "longitude": lng}}
            )


def test_current_location_is_validated_and_preferred_as_search_origin():
    from app.schemas.toilet import AiSearchLocation, AiSearchRequest
    from app.services.ai_search_service import resolve_search_origin

    req = AiSearchRequest.model_validate(
        {
            "criteria": {"radius": 900},
            "location": {"latitude": 10.77, "longitude": 106.7},
            "currentLocation": {"latitude": 10.80, "longitude": 106.72},
        }
    )
    assert req.current_location is not None
    assert resolve_search_origin(req.location, req.current_location) == (10.80, 106.72)
    # Không có GPS hiện tại -> vẫn dùng tâm client gửi như cũ.
    assert resolve_search_origin(req.location, None) == (10.77, 106.7)
    # Chấp nhận snake_case khi client khác gửi.
    snake = AiSearchRequest.model_validate(
        {
            "criteria": {},
            "location": {"latitude": 10.77, "longitude": 106.7},
            "current_location": {"latitude": 10.81, "longitude": 106.73},
        }
    )
    assert snake.current_location == AiSearchLocation(latitude=10.81, longitude=106.73)
    # Toạ độ GPS hiện tại ngoài miền hợp lệ bị chặn ngay tại schema.
    for lat, lng in ((200, 106.7), (10.77, 500), (-91, 0)):
        with pytest.raises(ValidationError):
            AiSearchRequest.model_validate(
                {
                    "criteria": {},
                    "location": {"latitude": 10.77, "longitude": 106.7},
                    "currentLocation": {"latitude": lat, "longitude": lng},
                }
            )


def test_request_requires_location():
    from app.schemas.toilet import AiSearchRequest

    with pytest.raises(ValidationError):
        AiSearchRequest.model_validate({"criteria": {"isFree": True}})


def test_request_extra_top_level_keys_ignored():
    from app.schemas.toilet import AiSearchRequest

    req = AiSearchRequest.model_validate(
        {
            "criteria": {"radius": 900, "latitude": 10.0},
            "location": {"latitude": 10.77, "longitude": 106.7},
            "limit": 20,
            "lat": 99,
        }
    )
    assert req.criteria.radius == 900
    assert req.location.latitude == 10.77
