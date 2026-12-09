import re

# Dữ liệu OSM cũ có name dạng "Nhà vệ sinh công cộng (10.7679, 106.6890)".
# Chuẩn hoá ở tầng response để mọi client không thấy toạ độ thô.
_COORD_SUFFIX = re.compile(
    r"\s*\(\s*-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?\s*\)\s*$"
)
FALLBACK_NAME = "Nhà vệ sinh công cộng"


def display_name(name: str | None) -> str:
    cleaned = _COORD_SUFFIX.sub("", name or "").strip()
    return cleaned or FALLBACK_NAME
