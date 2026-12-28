from dataclasses import dataclass
import time
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer
from jose import jwt
from sqlalchemy.orm import Session

from app.core.cache import token_revoked_at
from app.core.config import get_settings
from app.core.database import get_db
from app.models.user_session import UserSession
from app.services.session_service import aware, get_active_session, utcnow

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthInfo:
    user_id: str
    session: UserSession | None = None

    @property
    def session_id(self) -> str | None:
        return str(self.session.id) if self.session is not None else None


def create_token(user_id: str) -> str:
    """Backward-compat: access token ngắn hạn (15 phút)."""
    return create_access_token(user_id)


def create_access_token(user_id: str, sid: str | None = None) -> str:
    s = get_settings()
    payload = {"sub": user_id, "typ": "access", "iat": time.time(),
               "exp": datetime.now(timezone.utc) + timedelta(minutes=s.ACCESS_TOKEN_EXPIRE_MINUTES)}
    if sid:
        payload["sid"] = str(sid)
    return jwt.encode(payload, s.JWT_SECRET, algorithm=s.JWT_ALG)


def create_refresh_token(user_id: str, sid: str | None = None) -> str:
    s = get_settings()
    payload = {"sub": user_id, "typ": "refresh", "iat": time.time(),
               "exp": datetime.now(timezone.utc) + timedelta(days=s.REFRESH_TOKEN_EXPIRE_DAYS)}
    if sid:
        payload["sid"] = str(sid)
    return jwt.encode(payload, s.JWT_SECRET, algorithm=s.JWT_ALG)


def decode_token_claims(token: str, expect_typ: str | None = "access") -> dict:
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
    return payload


def decode_token(token: str, expect_typ: str | None = "access") -> str:
    return str(decode_token_claims(token, expect_typ=expect_typ)["sub"])


def _resolve_session(db: Session, sid, user_id: str) -> UserSession:
    if not sid:
        raise ValueError("invalid token")
    session = get_active_session(db, sid, user_id)
    if session is not None:
        return session
    try:
        sid_uuid = uuid.UUID(str(sid))
    except (ValueError, AttributeError, TypeError):
        raise ValueError("invalid token")
    raw = db.get(UserSession, sid_uuid)
    if raw is None or str(raw.user_id) != str(user_id):
        raise ValueError("invalid token")
    if raw.revoked_at is not None:
        raise ValueError("session revoked")
    if aware(raw.expires_at) <= utcnow():
        raise ValueError("session expired")
    raise ValueError("invalid token")


def get_current_auth(
    token=Depends(bearer),
    db: Session = Depends(get_db),
) -> AuthInfo:
    if not token:
        raise HTTPException(401, "missing token")
    try:
        payload = decode_token_claims(token.credentials, expect_typ="access")
        sub = str(payload["sub"])
        sid = payload.get("sid")
        session = _resolve_session(db, sid, sub) if sid else None
        return AuthInfo(user_id=sub, session=session)
    except HTTPException:
        raise
    except Exception as exc:
        detail = str(exc)
        if detail in ("session revoked", "session expired"):
            raise HTTPException(401, detail)
        raise HTTPException(401, "invalid token")


def get_current_user(auth: AuthInfo = Depends(get_current_auth)) -> str:
    return auth.user_id


def get_optional_user(
    token=Depends(bearer),
    db: Session = Depends(get_db),
) -> str | None:
    """User id nếu request có Bearer hợp lệ; thiếu/sai token -> None (ẩn danh)."""
    if not token:
        return None
    try:
        payload = decode_token_claims(token.credentials, expect_typ="access")
        sub = str(payload["sub"])
        sid = payload.get("sid")
        if sid:
            _resolve_session(db, sid, sub)
        return sub
    except Exception:
        return None
