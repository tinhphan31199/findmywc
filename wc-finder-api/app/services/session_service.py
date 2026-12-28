from datetime import datetime, timedelta, timezone
import uuid

from fastapi import Request
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import _client_key
from app.models.user import User
from app.models.user_session import UserSession


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _clip(value, max_len: int) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text[:max_len] if text else None


def extract_session_metadata(request: Request | None, body=None) -> dict:
    headers = request.headers if request is not None else {}
    body_device_id = getattr(body, "device_id", None)
    body_device_name = getattr(body, "device_name", None)
    body_platform = getattr(body, "platform", None)
    body_app_version = getattr(body, "app_version", None)
    ip = _client_key(request) if request is not None else None
    return {
        "device_id": _clip(
            headers.get("x-device-id") or body_device_id, 128
        ),
        "device_name": _clip(
            headers.get("x-device-name") or body_device_name, 120
        ),
        "platform": _clip(
            headers.get("x-device-platform")
            or headers.get("x-platform")
            or body_platform,
            32,
        ),
        "app_version": _clip(
            headers.get("x-app-version") or body_app_version, 40
        ),
        "ip": _clip(ip, 100),
        "user_agent": _clip(headers.get("user-agent"), 1024),
    }


def create_user_session(
    db: Session,
    user: User,
    request: Request | None = None,
    body=None,
) -> UserSession:
    now = utcnow()
    expires = now + timedelta(days=get_settings().REFRESH_TOKEN_EXPIRE_DAYS)
    session = UserSession(
        user_id=user.id,
        created_at=now,
        last_seen_at=now,
        expires_at=expires,
        in_app=True,
        **extract_session_metadata(request, body),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def get_active_session(
    db: Session,
    session_id: str | uuid.UUID,
    user_id: str | None = None,
) -> UserSession | None:
    try:
        sid = (
            session_id
            if isinstance(session_id, uuid.UUID)
            else uuid.UUID(str(session_id))
        )
    except (ValueError, AttributeError, TypeError):
        return None
    session = db.get(UserSession, sid)
    if session is None:
        return None
    if user_id is not None and str(session.user_id) != str(user_id):
        return None
    if session.revoked_at is not None:
        return None
    if aware(session.expires_at) <= utcnow():
        return None
    return session


def touch_session(
    db: Session,
    session: UserSession,
    in_app: bool | None = None,
) -> datetime:
    now = utcnow()
    session.last_seen_at = now
    if in_app is not None:
        session.in_app = in_app
    db.commit()
    return now


def refresh_user_session(db: Session, session: UserSession) -> datetime:
    now = utcnow()
    session.last_seen_at = now
    session.expires_at = now + timedelta(
        days=get_settings().REFRESH_TOKEN_EXPIRE_DAYS
    )
    db.commit()
    return now


def revoke_user_sessions(
    db: Session,
    user_id: str | uuid.UUID,
    reason: str,
    revoked_by: str | None = None,
) -> int:
    try:
        uid = user_id if isinstance(user_id, uuid.UUID) else uuid.UUID(str(user_id))
    except (ValueError, AttributeError, TypeError):
        return 0
    result = db.execute(
        update(UserSession)
        .where(
            UserSession.user_id == uid,
            UserSession.revoked_at.is_(None),
        )
        .values(
            revoked_at=utcnow(),
            revoked_reason=reason,
            revoked_by=revoked_by,
        )
    )
    db.commit()
    return int(result.rowcount or 0)
