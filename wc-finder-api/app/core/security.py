from datetime import datetime, timedelta, timezone
from jose import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer
from app.core.config import get_settings

bearer = HTTPBearer(auto_error=False)


def create_token(user_id: str) -> str:
    """Backward-compat: access token ngắn hạn (15 phút)."""
    return create_access_token(user_id)


def create_access_token(user_id: str) -> str:
    s = get_settings()
    return jwt.encode({"sub": user_id, "typ": "access",
                       "exp": datetime.now(timezone.utc) + timedelta(minutes=s.ACCESS_TOKEN_EXPIRE_MINUTES)},
                      s.JWT_SECRET, algorithm=s.JWT_ALG)


def create_refresh_token(user_id: str) -> str:
    s = get_settings()
    return jwt.encode({"sub": user_id, "typ": "refresh",
                       "exp": datetime.now(timezone.utc) + timedelta(days=s.REFRESH_TOKEN_EXPIRE_DAYS)},
                      s.JWT_SECRET, algorithm=s.JWT_ALG)


def decode_token(token: str, expect_typ: str | None = "access") -> str:
    s = get_settings()
    payload = jwt.decode(token, s.JWT_SECRET, algorithms=[s.JWT_ALG])
    if expect_typ and payload.get("typ", "access") != expect_typ:
        raise ValueError(f"wrong token type: {payload.get('typ')}")
    return str(payload["sub"])

def get_current_user(token=Depends(bearer)):
    if not token:
        raise HTTPException(401, "missing token")
    try:
        return decode_token(token.credentials, expect_typ="access")
    except Exception:
        raise HTTPException(401, "invalid token")
