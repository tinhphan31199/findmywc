# Design — Province/Ward Sync Worker (provinces.open-api.vn v2)

Ngày: 2026-09-16
Trạng thái: Approved (Cách A — 2 bảng riêng)
File triển khai:
- `wc-finder-api/app/workers/province_sync.py` (mới)
- `wc-finder-api/app/models/province.py` (mới: Province + Ward)
- `wc-finder-api/app/api/routes/provinces.py` (mới)
- `wc-finder-api/migrations/versions/0008_provinces_wards.py` (mới)

## 1. Mục tiêu
Đồng bộ danh mục tỉnh/thành phố + phường/xã/đặc khu từ `https://provinces.open-api.vn/api/v2/` vào DB để làm danh mục tra cứu cho frontend (2 dropdown: chọn thành phố → chọn phường/xã + search). Không gắn FK vào `toilets` ở giai đoạn này.

Nguồn sau sáp nhập 2025: 34 provinces, mỗi province → wards (phường/xã/đặc khu). Không còn cấp district.

## 2. Phạm vi / Phi mục tiêu
- Trong phạm vi: worker CLI sync all + sync 1 tỉnh, 2 bảng `provinces`/`wards`, 2 endpoint GET tra cứu + search `ilike`, tests pure không cần mạng/DB.
- Ngoài phạm vi: FK `toilets.province_code/ward_code`, reverse-geocode WC theo lat/lng, cron scheduling, cache Redis, proxy trực tiếp không lưu DB.

## 3. Kiến trúc
Pattern y hệt `osm_import.py` hiện có:

```
app/workers/province_sync.py
├── BASE_URL = "https://provinces.open-api.vn/api/v2"
├── USER_AGENT = "wc-finder/0.1"
├── build_province_record(raw)  # pure: raw JSON -> dict
├── build_ward_record(raw)      # pure: raw JSON -> dict
├── fetch_provinces()           # GET /p/ -> list[raw]
├── fetch_wards(province_code)  # GET /p/{code}?depth=2 -> raw.wards[]
├── upsert_province(db, rec)    # ON CONFLICT(code) DO UPDATE
├── upsert_ward(db, rec)        # ON CONFLICT(code) DO UPDATE
├── run_all()                   # orchestration: provinces -> loop wards
└── run_one(province_code)      # sync 1 tỉnh

app/models/province.py
├── Province(code PK Integer, name, codename, division_type, phone_code)
└── Ward(code PK Integer, name, codename, division_type, province_code FK)

app/api/routes/provinces.py
├── GET /api/v1/provinces?search=
└── GET /api/v1/provinces/{code}/wards?search=
```

CLI:
```bash
python -m app.workers.province_sync
python -m app.workers.province_sync --province-code 79
```
Không args = sync all. In stats `{"provinces":34, "wards":3300, "updated":...}`.

## 4. Data flow
```text
CLI run_all
  ↓
fetch_provinces: GET https://provinces.open-api.vn/api/v2/p/
  headers: {User-Agent: wc-finder/0.1}, timeout 30s
  → [{name, code, division_type, codename, phone_code, wards:[]}]
  ↓
build_province_record(raw):
  {code:int, name:str, codename:str, division_type:str, phone_code:int|None}
  ↓
upsert_province: INSERT ... ON CONFLICT(code) DO UPDATE SET name, codename, division_type, phone_code
  ↓ (loop từng province_code)
fetch_wards(code): GET /p/{code}?depth=2
  → {code, name, ..., wards:[{name, code, division_type, codename, province_code}]}
  ↓
build_ward_record(raw):
  {code:int, name:str, codename:str, division_type:str, province_code:int}
  ↓
upsert_ward: INSERT ... ON CONFLICT(code) DO UPDATE
  ↓
stats: {provinces, wards, errors[]}
```

API tra cứu:
```text
GET /api/v1/provinces?search=hồ
  → SELECT * FROM provinces WHERE name ILIKE %search% ORDER BY name
  → [{code:79, name:"Thành phố Hồ Chí Minh", codename:"ho_chi_minh", division_type:"thành phố trung ương", phone_code:28}]

GET /api/v1/provinces/79/wards?search=tân
  → SELECT * FROM wards WHERE province_code=79 AND name ILIKE %search% ORDER BY name
  → [{code:26737, name:"Phường Tân Định", codename:"phuong_tan_dinh", division_type:"phường", province_code:79}]
```
Không phân trang ở MVP (34 tỉnh, ~168 wards/tỉnh trung bình — payload nhỏ). Thêm `limit=200` mặc định cho wards để tránh response quá lớn.

## 5. Xử lý lỗi (fail-soft, giữ triết lý osm_import)
- HTTP non-200/timeout từng tỉnh → log.warning + ghi vào `errors[]`, continue tỉnh tiếp theo, không abort all.
- DB unreachable (SessionLocal fail) → return `{"provinces":0, "wards":0, "error":"db unreachable"}`.
- Từng record lỗi (thiếu code/name) → log.warning + skip, vẫn cộng stats.
- Upsert dùng transaction per-province (commit sau mỗi tỉnh) để 1 tỉnh lỗi không rollback các tỉnh đã xong.
- Không retry mirror (nguồn duy nhất, không có mirror như Overpass).

## 6. Testing
- `tests/test_province_sync.py` (mới, không cần network/DB):
  - `build_province_record` với raw mẫu `{name:"Thành phố Hồ Chí Minh", code:79, ...}` → dict đúng.
  - `build_ward_record` với raw mẫu `{name:"Phường Tân Định", code:26737, province_code:79}` → dict đúng.
  - `build_ward_record` thiếu code → raise ValueError (test pure).
- Verify thủ công: `python -m app.workers.province_sync --province-code 79` → kiểm tra log stats + query DB.
- Verify API: `GET /api/v1/provinces`, `GET /api/v1/provinces/79/wards?search=tân`.

## 7. Migration
`0008_provinces_wards.py`:
```sql
CREATE TABLE provinces (
  code INTEGER PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  codename VARCHAR(255),
  division_type VARCHAR(100),
  phone_code INTEGER
);
CREATE TABLE wards (
  code INTEGER PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  codename VARCHAR(255),
  division_type VARCHAR(100),
  province_code INTEGER NOT NULL REFERENCES provinces(code)
);
CREATE INDEX idx_wards_province ON wards(province_code);
CREATE INDEX idx_provinces_name ON provinces(name);
CREATE INDEX idx_wards_name ON wards(name);
```

## 8. Rủi ro / Lưu ý
- API gốc không version lock — nếu đổi field thì `build_*` phải tolerant (dùng `.get()`).
- Tổng ~3300+ wards, sync all ~35 requests — chạy mất ~30-60s, nên chạy cron weekly, không chạy mỗi lần start app.
- Search `ilike %...%` chưa dấu/tách từ hoàn hảo tiếng Việt — đủ cho MVP dropdown, nâng cấp full-text sau nếu cần.
