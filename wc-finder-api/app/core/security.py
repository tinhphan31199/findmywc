from datetime import datetime, timedelta, timezone
from jose import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer
from app.core.config import get_settings

bearer = HTTPBearer(auto_error=False)

def create_token(user_id: str) -> str:
    s = get_settings()
    return jwt.encode({"sub": user_id, "exp": datetime.now(timezone.utc) + timedelta(days=30)},
                      s.JWT_SECRET, algorithm=s.JWT_ALG)

def get_current_user(token=Depends(bearer)):
    if not token:
        raise HTTPException(401, "missing token")
    try:
        return jwt.decode(token.credentials, get_settings().JWT_SECRET,
                          algorithms=[get_settings().JWT_ALG])["sub"]
    except Exception:
        raise HTTPException(401, "invalid token")
