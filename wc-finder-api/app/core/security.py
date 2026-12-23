import time
from datetime import datetime, timedelta, timezone
from jose import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer
from app.core.cache import token_revoked_at
from app.core.config import get_settings

bearer = HTTPBearer(auto_error=False)


def create_token(user_id: str) -> str:
    """Backward-compat: access token ngắn hạn (15 phút)."""
    return create_access_token(user_id)


def create_access_token(user_id: str) -> str:
    s = get_settings()
    return jwt.encode({"sub": user_id, "typ": "access", "iat": time.time(),
                       "exp": datetime.now(timezone.utc) + timedelta(minutes=s.ACCESS_TOKEN_EXPIRE_MINUTES)},
                      s.JWT_SECRET, algorithm=s.JWT_ALG)


def create_refresh_token(user_id: str) -> str:
    s = get_settings()
    return jwt.encode({"sub": user_id, "typ": "refresh", "iat": time.time(),
                       "exp": datetime.now(timezone.utc) + timedelta(days=s.REFRESH_TOKEN_EXPIRE_DAYS)},
                      s.JWT_SECRET, algorithm=s.JWT_ALG)


def decode_token(token: str, expect_typ: str | None = "access") -> str:
    s = get_settings()
    payload = jwt.decode(token, s.JWT_SECRET, algorithms=[s.JWT_ALG])
    if expect_typ and payload.get("typ", "access") != expect_typ:
        raise ValueError(f"wrong token type: {payload.get('typ')}")
    sub = str(payload["sub"])
    # Token cấp trước lần reset mật khẩu / xoá tài khoản gần nhất thì vô hiệu.
    revoked_at = token_revoked_at(sub)
    if revoked_at is not None:
        try:
            iat = float(payload.get("iat") or 0)
        except (TypeError, ValueError):
            iat = 0.0
        if iat < revoked_at:
            raise ValueError("token revoked")
    return sub

def get_current_user(token=Depends(bearer)):
    if not token:
        raise HTTPException(401, "missing token")
    try:
        return decode_token(token.credentials, expect_typ="access")
    except Exception:
        raise HTTPException(401, "invalid token")


def get_optional_user(token=Depends(bearer)) -> str | None:
    """User id nếu request có Bearer hợp lệ; thiếu/sai token -> None (ẩn danh)."""
    if not token:
        return None
    try:
        return decode_token(token.credentials, expect_typ="access")
    except Exception:
        return None
