# Design — OSM City Worker (area filter, lưu thẳng DB)

Ngày: 2026-09-16
Trạng thái: Approved (hướng B)
File triển khai: `wc-finder-api/app/workers/osm_import.py` (mở rộng, không tạo file mới)

## 1. Mục tiêu
Worker nhận tên thành phố (`--city "Ho Chi Minh City"`), query OpenStreetMap theo boundary hành chính chính xác (Overpass `area`), normalize tags WC, deduplicate 30m, upsert thẳng vào PostGIS `toilets`.

Không lưu file JSON trung gian (theo quyết định user: "Lưu thẳng vào DB").

## 2. Phạm vi / Phi mục tiêu
- Trong phạm vi: geocode city → area_id, query nwr `amenity=toilets` trong area, hỗ trợ node + way/relation (via `out center`), CLI `--city` / `--bbox`互斥, fail-soft, tests thuần khiết.
- Ngoài phạm vi: enrichment (giờ mở cửa, địa chỉ ngược), verification queue, cron scheduling, cache Redis, file `data/*.json`.

## 3. Kiến trúc
Mở rộng module hiện tại, giữ backward-compat:

```
app/workers/osm_import.py
├── OVERPASS, NOMINATIM consts
├── map_tags(tags)               # giữ nguyên
├── build_upsert_record(el)      # mở rộng: hỗ trợ center.lat/center.lon
├── fetch(bbox)                  # giữ nguyên (bbox mode)
├── geocode_city(city)           # MỚI: Nominatim → area_id
├── build_area_query(area_id)    # MỚI: pure, trả về QL string
├── fetch_by_area(area_id)       # MỚI: POST Overpass
├── upsert_record(db, record)    # giữ nguyên (DEDUP_RADIUS_M=30)
├── run(bbox)                    # giữ nguyên
└── run_by_city(city)            # MỚI: orchestration
```

CLI:
```bash
python -m app.workers.osm_import --city "Ho Chi Minh City"
python -m app.workers.osm_import --city "Ha Noi"
python -m app.workers.osm_import --bbox "10.3,106.3,11.2,107.1"  # cũ, vẫn chạy
```
`--city` và `--bbox`互斥 (argparse mutually exclusive). Nếu không truyền gì, dùng DEFAULT_BBOX cũ.

## 4. Data flow
```text
CLI --city
  ↓
geocode_city: GET https://nominatim.openstreetmap.org/search
  params: {q=city, format=jsonv2, limit=1, addressdetails=0}
  headers: {User-Agent: wc-finder/0.1}
  → pick osm_type==relation ưu tiên, else first result
  → area_id = 3600000000 + osm_id
  ↓
build_area_query(area_id):
  [out:json][timeout:60];
  area(<area_id>)->.a;
  (node["amenity"="toilets"](area.a);
   way["amenity"="toilets"](area.a);
   relation["amenity"="toilets"](area.a););
  out center;
  ↓
fetch_by_area: POST OVERPASS, timeout 60-90s
  ↓ elements[]
build_upsert_record(el):
  - node: lat=el.lat, lon=el.lon
  - way/relation: lat=el.center.lat, lon=el.center.lon (skip nếu thiếu)
  - tags via map_tags → {is_free, wheelchair, opening_hours, name, gender}
  - source=OSM, source_id={type}/{id}
  ↓
upsert_record: skip nếu thiếu lat/lon → search_nearby(lat,lng,30m,5) → deduped nếu có → else INSERT Toilet(verification_status=UNVERIFIED, location=ST_GeogFromText)
  ↓
stats: {city, area_id, display_name, fetched, created, deduped, skipped}
```

## 5. Xử lý lỗi (fail-soft, giữ triết lý hiện tại)
- Nominatim empty/timeout → return `{"fetched":0, "error":"city not found: ..."}` + log.warning, không raise.
- Overpass 429/timeout → return `{"fetched":0, "error":...}`.
- DB unreachable (SessionLocal fail) → return `{"fetched":N, "upserted":0, "error":"db unreachable"}`.
- Từng element lỗi → log.warning + continue, vẫn cộng stats.
- Nominatim: sleep 1s trước request để tôn trọng usage policy (1 req/s).

## 6. Testing
- Mở rộng `tests/test_cache_osm.py` (không cần network/DB):
  - `build_area_query(123)` chứa `area(123)` và `amenity` và `out center`.
  - `build_upsert_record` với way có `center` → lat/lon đúng, source_id `way/123`.
  - `build_upsert_record` thiếu coords → record lat=None → upsert skip (test pure, không cần DB).
  - `map_tags` giữ nguyên.
- Verify thủ công: `python -m app.workers.osm_import --city "Ho Chi Minh City"` → kiểm tra log stats.

## 7. Rủi ro / Lưu ý
- Tên thành phố mơ hồ ("Ho Chi Minh" có nhiều kết quả) → ưu tiên relation có `addresstype=city/state`, log `display_name` để user kiểm tra.
- Area lớn (TP.HCM) query có thể chậm/timeout → để timeout 60-90s, chỉ lấy `amenity=toilets`, dùng `out center` (không `out geom`).
- Nominatim yêu cầu User-Agent hợp lệ, không spam.
