"""Job đồng bộ bộ data cây xăng + cửa hàng tiện lợi vào DB.

Nguồn: cay-xang-tien-loi-viet-nam-link-anh-danh-gia-ban-sach.json (ưu tiên
file gốc ở root repo khi chạy local, fallback bản trong app/seeds cho Docker).

Đồng bộ:
- toilets: khớp theo source_id (Google/OSM) hoặc <= 30m; tạo mới nếu chưa có
  (loai -> GAS_STATION / CONVENIENCE_STORE); bỏ qua điểm đã đóng cửa.
- đánh giá: danh_gia_sao / so_luot_danh_gia -> toilets.rating / review_count.
- thảo luận: binh_luan -> reviews (số sao + nội dung + thời gian tương đối).
- ảnh địa điểm: link_anh -> toilet_photos.
- ảnh thảo luận: link_anh_trong_binh_luan -> toilet_photos.review_id.

Usage:
    python -m app.workers.fuel_retail_import
    python -m app.workers.fuel_retail_import --json <path>
"""
import argparse
import logging
from pathlib import Path

from app.workers.google_maps_import import SEED_DIR, sync_google_maps_json

_FILENAME = "cay-xang-tien-loi-viet-nam-link-anh-danh-gia-ban-sach.json"
_ROOT_JSON = Path(__file__).resolve().parents[2] / _FILENAME
_SEED_JSON = SEED_DIR / _FILENAME
DEFAULT_JSON = _ROOT_JSON if _ROOT_JSON.exists() else _SEED_JSON


def sync_fuel_retail_json(json_path: str | Path | None = None) -> dict:
    """Chạy job đồng bộ ảnh + đánh giá + thảo luận + ảnh thảo luận."""
    return sync_google_maps_json(json_path or DEFAULT_JSON)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=None, help=f"File JSON (mặc định: {DEFAULT_JSON})")
    args = ap.parse_args()
    print(sync_fuel_retail_json(args.json))
