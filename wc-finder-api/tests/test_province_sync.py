# RED: failing tests for province/ward sync worker (open-api.vn v2)
def test_build_province_record():
    from app.workers.province_sync import build_province_record
    raw = {"name": "Thành phố Hồ Chí Minh", "code": 79, "codename": "ho_chi_minh",
           "division_type": "thành phố trung ương", "phone_code": 28}
    rec = build_province_record(raw)
    assert rec["code"] == 79
    assert rec["name"] == "Thành phố Hồ Chí Minh"
    assert rec["codename"] == "ho_chi_minh"
    assert rec["phone_code"] == 28


def test_build_ward_record():
    from app.workers.province_sync import build_ward_record
    raw = {"name": "Phường Tân Định", "code": 26737, "codename": "phuong_tan_dinh",
           "division_type": "phường", "province_code": 79}
    rec = build_ward_record(raw)
    assert rec["code"] == 26737
    assert rec["name"] == "Phường Tân Định"
    assert rec["province_code"] == 79


def test_build_ward_record_missing_code_raises():
    from app.workers.province_sync import build_ward_record
    import pytest
    with pytest.raises(ValueError):
        build_ward_record({"name": "X"})
