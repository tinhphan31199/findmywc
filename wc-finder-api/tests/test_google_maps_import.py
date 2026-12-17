"""Unit test cho google_maps_import (chỉ pure functions, không cần DB)."""
from app.workers.google_maps_import import (
    build_google_record,
    is_closed_item,
    parse_google_hours,
    parse_relative_time,
)


def test_parse_hours_24h_variants():
    for text in ("Open 24 hours", "Mở cả ngày", "24/7", "Mở 24 giờ, Mon-Sun"):
        r = parse_google_hours(text)
        assert r["opening_hours"] == "24/7"
        assert r["is_open_24h"] is True


def test_parse_hours_explicit_range():
    r = parse_google_hours("Mon-Sun 05:00-23:00")
    assert (r["opening_hours"], r["opening_time"], r["closing_time"]) == (
        "05:00-23:00", "05:00", "23:00")
    r = parse_google_hours("Daily 9 AM-4 PM")
    assert r["opening_hours"] == "09:00-16:00"
    r = parse_google_hours("Hằng ngày 05:00-22:00")
    assert r["opening_hours"] == "05:00-22:00"


def test_parse_hours_meridiem_inference():
    # Vế đầu không ghi PM nhưng cùng buổi chiều với vế sau.
    assert parse_google_hours("Daily 4:00–11:00 PM")["opening_hours"] == "16:00-23:00"
    assert parse_google_hours("Daily 11 AM-2:30 PM")["opening_hours"] == "11:00-14:30"


def test_parse_hours_range_priority_over_24h_marker():
    # Có range tường minh thì không gộp thành 24/7 cả tuần.
    r = parse_google_hours("Mon-Fri 6:40 AM-7 PM; Sat-Sun Open 24 hours")
    assert r["opening_hours"] == "06:40-19:00"


def test_parse_hours_partial():
    r = parse_google_hours("Open · Closes 10 PM")
    assert r["opening_hours"] is None and r["closing_time"] == "22:00"
    r = parse_google_hours("Closed · Opens 8 AM Sat")
    assert r["opening_time"] == "08:00"
    # "Đã đóng cửa · Mở cửa lúc 07:00": không được nhầm 07:00 thành giờ đóng.
    r = parse_google_hours("Đã đóng cửa · Mở cửa lúc 07:00")
    assert r["opening_time"] == "07:00" and r["closing_time"] is None
    r = parse_google_hours("Đang mở, đóng 21:30")
    assert r["closing_time"] == "21:30"


def test_parse_hours_unparseable():
    assert parse_google_hours("Lịch hằng ngày theo listing")["opening_hours"] is None
    assert parse_google_hours(None)["is_open_24h"] is None


def test_parse_relative_time():
    from datetime import datetime, timezone
    now = datetime(2026, 12, 11, tzinfo=timezone.utc)
    assert parse_relative_time("a month ago", now).month == 11
    assert parse_relative_time("3 tháng trước", now).month == 9
    assert parse_relative_time("một năm trước", now).year == 2025
    assert parse_relative_time("2 weeks ago", now).day == 27
    assert parse_relative_time("Edited 6 years ago", now).year == 2020
    assert parse_relative_time("") is None
    assert parse_relative_time("unknown") is None


def test_build_google_record():
    rec = build_google_record({
        "id": "lt_abc", "ten": "WC Test", "tinh_thanh": "TP HCM",
        "khu_vuc": "P1", "dia_chi_google": "1 Đường A",
        "toa_do": {"lat": 10.5, "lng": 106.6},
        "danh_gia_sao": 4.5, "so_luot_danh_gia": 12,
        "gio_mo_cua": "Mon-Sun 05:00-23:00", "trang_thai": "found_toilet_listing",
    })
    assert rec["source"] == "GOOGLE_MAPS"
    assert rec["source_id"] == "lt_abc"
    assert rec["address"] == "1 Đường A, P1, TP HCM"
    assert rec["rating"] == 4.5 and rec["review_count"] == 12
    assert rec["toilet_type"] == "PUBLIC"
    assert rec["opening_hours"] == "05:00-23:00"
    # Trạng thái không phải toilet listing -> không gán type.
    rec = build_google_record({"id": "lt_x", "ten": "Quán", "toa_do": {"lat": 1, "lng": 2},
                               "trang_thai": "found_host_venue"})
    assert rec["toilet_type"] is None


def test_build_google_record_loai_and_name_fallback():
    rec = build_google_record({
        "id": "node/1", "loai": "cay_xang", "ten": None,
        "thuong_hieu": "Petrolimex", "toa_do": {"lat": 10.0, "lng": 106.0},
        "trang_thai": "no_listing_found",
    })
    assert rec["toilet_type"] == "GAS_STATION"
    assert rec["name"] == "Cây xăng Petrolimex"
    rec = build_google_record({
        "id": "way/2", "loai": "cua_hang_tien_loi", "ten": "Circle K A",
        "toa_do": {"lat": 10.0, "lng": 106.0}, "trang_thai": "found",
    })
    assert rec["toilet_type"] == "CONVENIENCE_STORE"
    assert rec["name"] == "Circle K A"
    rec = build_google_record({
        "id": "node/3", "loai": "cay_xang", "ten": None, "ten_osm": None,
        "toa_do": {"lat": 10.0, "lng": 106.0},
    })
    assert rec["name"] == "Cây xăng"
    rec = build_google_record({
        "id": "node/4", "loai": "cay_xang", "ten": "", "ten_osm": "Petro B",
        "toa_do": {"lat": 10.0, "lng": 106.0},
    })
    assert rec["name"] == "Petro B"


def test_is_closed_item():
    assert is_closed_item({"trang_thai_dong_cua": "dong_cua_vinh_vien"})
    assert is_closed_item({"trang_thai_dong_cua": "tam_dong_cua"})
    assert is_closed_item({"gio_mo_cua": "Permanently closed"})
    assert is_closed_item({"gio_mo_cua": "Tạm thời đóng cửa"})
    assert not is_closed_item({"gio_mo_cua": "Open 24 hours"})
    assert not is_closed_item({"trang_thai_dong_cua": None})
    assert not is_closed_item({"gio_mo_cua": "Đã đóng cửa · Mở cửa lúc 07:00"})
