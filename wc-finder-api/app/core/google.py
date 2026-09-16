"""Google OAuth config loaded from env and/or client secret files.

Files live server-side in secrets/ (never bundled in the app):
  - client_secret_web.json      Web OAuth client      {"web": {...}}
  - client_secret_android.json  Android OAuth client  {"installed": {...}}
  - client_ios.plist            iOS GoogleService file (CLIENT_ID key)

GOOGLE_CLIENT_SECRET_FILE accepts one path or several comma-separated paths.
"""
import json
import plistlib
from functools import lru_cache

from app.core.config import get_settings


class GoogleConfigError(Exception):
    pass


def _ids_from_file(path: str) -> list[str]:
    try:
        with open(path, "rb") as f:
            raw = f.read()
    except FileNotFoundError:
        raise GoogleConfigError(f"không tìm thấy file google secret: {path}")
    except OSError as e:
        raise GoogleConfigError(f"không đọc được file google secret {path}: {e}")
    try:
        if path.endswith(".plist"):
            data = plistlib.loads(raw)
            cids = [data.get("CLIENT_ID")] if isinstance(data, dict) else []
        else:
            data = json.loads(raw)
            if not isinstance(data, dict):
                raise GoogleConfigError(
                    f"file google secret không đúng định dạng: {path}"
                )
            cids = [
                (data.get(section) or {}).get("client_id")
                for section in ("web", "installed")
            ]
    except GoogleConfigError:
        raise
    except Exception as e:
        raise GoogleConfigError(f"file google secret lỗi ({path}): {e}")
    ids = [c for c in cids if c]
    if not ids:
        raise GoogleConfigError(f"file google secret không chứa client_id: {path}")
    return ids


@lru_cache(maxsize=1)
def google_client_ids() -> list[str]:
    settings = get_settings()
    ids = [c.strip() for c in settings.GOOGLE_CLIENT_IDS.split(",") if c.strip()]
    if settings.GOOGLE_CLIENT_SECRET_FILE:
        paths = [
            p.strip()
            for p in settings.GOOGLE_CLIENT_SECRET_FILE.split(",")
            if p.strip()
        ]
        for path in paths:
            for cid in _ids_from_file(path):
                if cid not in ids:
                    ids.append(cid)
    return ids
