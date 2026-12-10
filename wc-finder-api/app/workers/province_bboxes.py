"""Bbox cấp tỉnh cho OSM import toàn quốc.

Nguồn: Nominatim (boundingbox relation OSM), sinh 2026-12-10 — phản ánh
sáp nhập 01/07/2025: 34 đơn vị cấp tỉnh, phủ trọn địa giới 63 tỉnh cũ.
Vài bbox gồm đảo xa (Côn Đảo, Trường Sa, Phú Quý) nhưng vùng biển thưa dữ
liệu nên query vẫn nhẹ. Ninh Bình: OSM chưa index relation hợp nhất nên
dùng hợp bbox 3 tỉnh cũ (Ninh Bình + Hà Nam + Nam Định) kèm đệm.
Sinh lại bảng khi OSM cập nhật ranh giới.

Sinh lại bằng tay: query Nominatim từng tên tỉnh, lấy boundingbox của
relation boundary đầu tiên có tên khớp.
"""
import unicodedata

PROVINCES: list[dict] = [
    {"name": "Tỉnh An Giang", "bbox": "8.9946,103.0522,10.9623,105.5756"},
    {"name": "Thành phố Bắc Ninh", "bbox": "20.9693,105.8806,21.6263,107.0336"},
    {"name": "Tỉnh Cà Mau", "bbox": "8.1791,103.4821,9.6375,106.0553"},
    {"name": "Tỉnh Cao Bằng", "bbox": "22.3569,105.2667,23.1188,106.8376"},
    {"name": "Thành phố Cần Thơ", "bbox": "8.7025,105.2257,10.3252,106.4538"},
    {"name": "Thành phố Đà Nẵng", "bbox": "14.9514,107.2109,16.3340,109.0236"},
    {"name": "Tỉnh Đắk Lắk", "bbox": "12.1605,107.4842,13.6953,109.6665"},
    {"name": "Tỉnh Điện Biên", "bbox": "20.8927,102.1439,22.5479,103.5988"},
    {"name": "Thành phố Đồng Nai", "bbox": "10.5792,106.4116,12.2985,107.5778"},
    {"name": "Tỉnh Đồng Tháp", "bbox": "10.1348,105.1856,10.9735,106.9934"},
    {"name": "Tỉnh Gia Lai", "bbox": "12.9962,107.4508,14.7032,109.5849"},
    {"name": "Thành phố Hà Nội", "bbox": "20.5645,105.2890,21.3854,106.0200"},
    {"name": "Tỉnh Hà Tĩnh", "bbox": "17.9096,105.1035,18.7670,106.7537"},
    {"name": "Thành phố Hải Phòng", "bbox": "19.9178,106.1242,21.2370,107.9519"},
    {"name": "Thành phố Hồ Chí Minh", "bbox": "8.3457,105.9769,11.5016,108.4311"},
    {"name": "Thành phố Huế", "bbox": "15.9949,107.0343,17.1109,108.4806"},
    {"name": "Tỉnh Hưng Yên", "bbox": "20.0772,105.8953,21.0070,107.1193"},
    {"name": "Tỉnh Khánh Hòa", "bbox": "7.6921,108.5515,12.8685,114.8573"},
    {"name": "Tỉnh Lai Châu", "bbox": "21.6861,102.3206,22.8139,103.9858"},
    {"name": "Tỉnh Lâm Đồng", "bbox": "9.3780,107.2061,12.8125,109.4019"},
    {"name": "Tỉnh Lạng Sơn", "bbox": "21.3252,106.0954,22.4615,107.3641"},
    {"name": "Tỉnh Lào Cai", "bbox": "21.3259,103.5294,22.8449,105.1004"},
    {"name": "Tỉnh Nghệ An", "bbox": "18.5521,103.8746,20.0024,106.2645"},
    {"name": "Tỉnh Ninh Bình", "bbox": "19.4500,105.5500,20.7500,107.0000"},
    {"name": "Tỉnh Phú Thọ", "bbox": "20.3054,104.8143,21.7196,105.8571"},
    {"name": "Tỉnh Quảng Ngãi", "bbox": "13.9217,107.3354,15.7973,109.4632"},
    {"name": "Thành phố Quảng Ninh", "bbox": "20.4646,106.4392,21.6635,108.2086"},
    {"name": "Tỉnh Quảng Trị", "bbox": "16.3022,105.6077,18.1316,107.6920"},
    {"name": "Tỉnh Sơn La", "bbox": "20.5730,103.2123,22.0307,105.0253"},
    {"name": "Tỉnh Tây Ninh", "bbox": "10.3948,105.5004,11.7829,106.7472"},
    {"name": "Tỉnh Thái Nguyên", "bbox": "21.3265,105.4311,22.7414,106.2470"},
    {"name": "Tỉnh Thanh Hóa", "bbox": "19.1875,104.3760,20.6700,106.2691"},
    {"name": "Tỉnh Tuyên Quang", "bbox": "21.4976,104.3343,23.3927,105.5983"},
    {"name": "Tỉnh Vĩnh Long", "bbox": "9.0801,105.6819,10.3403,106.9934"},
]


def _fold(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower().replace("đ", "d"))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def select(names: str | None) -> list[dict]:
    """Lọc theo tên cách nhau dấu phẩy (không phân biệt hoa/thường/không
    dấu, khớp chứa). None/rỗng = tất cả. Không khớp gì -> [] (caller báo)."""
    if not names or not names.strip():
        return PROVINCES
    keys = [_fold(x.strip()) for x in names.split(",") if x.strip()]
    return [p for p in PROVINCES if any(k in _fold(p["name"]) for k in keys)]
