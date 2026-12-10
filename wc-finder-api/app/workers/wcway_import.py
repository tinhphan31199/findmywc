"""Đồng bộ nhà vệ sinh từ các file JSON dump wcway trong app/seeds vào DB.

Usage:
    python -m app.workers.wcway_import              # đồng bộ mọi file seed
    python -m app.workers.wcway_import --json <path>  # 1 file cụ thể
"""
import argparse
import logging
from pathlib import Path

from app.workers.osm_import import run_wcway_json

SEED_DIR = Path(__file__).resolve().parent.parent / "seeds"
SEED_FILES = [
    SEED_DIR / "nha-ve-sinh-cong-cong-tphcm-full-226.json",
    SEED_DIR / "nha-ve-sinh-cong-cong-viet-nam-tru-hcm.json",
]
DEFAULT_JSON = SEED_FILES[0]


def sync_toilets(json_path: str | Path = DEFAULT_JSON) -> dict:
    """Đọc 1 file JSON wcway -> upsert vào bảng toilets (dedup 30m, fail-soft)."""
    return run_wcway_json(str(json_path))


def sync_all_seed_files(files: list[str | Path] | None = None) -> dict:
    """Đồng bộ mọi file seed có mặt; trả tổng stats + chi tiết từng file."""
    totals = {"fetched": 0, "created": 0, "deduped": 0, "skipped": 0}
    per_file: dict[str, dict] = {}
    for raw in files or SEED_FILES:
        path = Path(raw)
        if not path.exists():
            per_file[path.name] = {"error": "file not found"}
            continue
        stats = sync_toilets(path)
        per_file[path.name] = stats
        for k in totals:
            totals[k] += int(stats.get(k) or 0)
    return {"total": totals, "files": per_file}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=None,
                    help="Chỉ đồng bộ 1 file JSON wcway (mặc định: mọi file trong app/seeds)")
    args = ap.parse_args()
    if args.json:
        print(sync_toilets(args.json))
    else:
        print(sync_all_seed_files())
