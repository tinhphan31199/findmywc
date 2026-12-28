from fastapi import APIRouter, BackgroundTasks, Query, Body, Depends, HTTPException, Request
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from datetime import datetime, timedelta, timezone
import hashlib
import httpx
import logging
import secrets
import time
import uuid
from app.core import mailer as mailer_mod
from app.core.cache import (
    GOOGLE_TOKEN_CACHE_TTL,
    cache_get,
    cache_set,
    google_token_cache_key,
    raw_delete,
    raw_get,
    raw_incr,
    revoke_user_tokens,
)
from app.core.database import get_db
from app.core.google import GoogleConfigError, google_client_ids
from app.core.mailer import MailNotConfigured, send_reset_code
from app.core.passwords import dummy_verify, hash_password, verify_password
from app.core.security import (
    AuthInfo,
    create_access_token,
    create_refresh_token,
    decode_token_claims,
    get_current_auth,
)
from app.services.session_service import (
    create_user_session,
    get_active_session,
    refresh_user_session,
    touch_session,
    utcnow,
)
from app.core.rate_limit import _client_key, limiter
from app.models.user import User
from app.models.user_session import UserSession
from app.models.password_reset import PasswordReset
from app.schemas.auth import (
    DeviceBody,
    DeviceMeta,
    ForgotBody,
    GoogleBody,
    LoginBody,
    RefreshBody,
    RegisterBody,
    ResetBody,
    SessionHeartbeatBody,
)

RESET_CODE_TTL_MINUTES = 10
RESET_CODE_MAX_ATTEMPTS = 5
RESET_COOLDOWN_SECONDS = 60
LOGIN_FAIL_LIMIT = 10
LOGIN_FAIL_WINDOW_SECONDS = 900

router = APIRouter(prefix="/auth", tags=["auth"])
log = logging.getLogger(__name__)


def _issue(device_id: str):
    uid = str(uuid.uuid5(uuid.NAMESPACE_DNS, device_id))
    return {"access_token": create_access_token(uid),
            "refresh_token": create_refresh_token(uid),
            "token_type": "bearer"}


@router.post("/anonymous")
@limiter.limit("30/minute")
def anonymous(request: Request,
              device_id: str | None = Query(default=None, min_length=8, max_length=128),
              body: DeviceBody | None = Body(default=None)):
    did = (body.device_id if body and body.device_id else device_id)
    if not did:
        raise HTTPException(422, "device_id required")
    return _issue(did)


@router.post("/token")
@limiter.limit("30/minute")
def token(request: Request, body: DeviceBody):
    return _issue(body.device_id)


def _auth_payload(user: User, request: Request, body, db: Session) -> dict:
    uid = str(user.id)
    session = create_user_session(db, user, request, body)
    sid = str(session.id)
    return {
        "access_token": create_access_token(uid, sid=sid),
        "refresh_token": create_refresh_token(uid, sid=sid),
        "token_type": "bearer",
        "user": {"id": uid, "email": user.email, "name": user.name},
    }


@router.post("/session/heartbeat")
@limiter.limit("30/minute")
def session_heartbeat(
    request: Request,
    body: SessionHeartbeatBody | None = Body(default=None),
    auth: AuthInfo = Depends(get_current_auth),
    db: Session = Depends(get_db),
):
    if auth.session is not None:
        in_app = True if body is None or body.in_app is None else body.in_app
        touch_session(db, auth.session, in_app=in_app)
    return {"ok": True}


@router.post("/session/ensure")
@limiter.limit("30/minute")
def ensure_session(
    request: Request,
    body: DeviceMeta | None = Body(default=None),
    auth: AuthInfo = Depends(get_current_auth),
    db: Session = Depends(get_db),
):
    if auth.session is not None:
        touch_session(db, auth.session, in_app=True)
        return {"ok": True, "created": False}
    try:
        user_uuid = uuid.UUID(str(auth.user_id))
    except (ValueError, AttributeError, TypeError):
        return {"ok": True, "created": False}
    user = db.get(User, user_uuid)
    if user is None:
        return {"ok": True, "created": False}
    session = create_user_session(db, user, request, body)
    sid = str(session.id)
    uid = str(user.id)
    return {
        "ok": True,
        "created": True,
        "access_token": create_access_token(uid, sid=sid),
        "refresh_token": create_refresh_token(uid, sid=sid),
        "token_type": "bearer",
    }


@router.post("/logout")
@limiter.limit("30/minute")
def logout(
    request: Request,
    auth: AuthInfo = Depends(get_current_auth),
    db: Session = Depends(get_db),
):
    if auth.session is not None:
        auth.session.in_app = False
        auth.session.revoked_at = utcnow()
        auth.session.revoked_reason = "logout"
        db.commit()
    return {"ok": True}


@router.post("/refresh")
@limiter.limit("30/minute")
def refresh(request: Request, body: RefreshBody, db: Session = Depends(get_db)):
    try:
        payload = decode_token_claims(body.refresh_token, expect_typ="refresh")
        uid = str(payload["sub"])
        sid = payload.get("sid")
    except Exception:
        raise HTTPException(401, "invalid refresh token")
    # Tài khoản đã bị xoá thì không được cấp token mới.
    try:
        user_uuid = uuid.UUID(str(uid))
    except (ValueError, AttributeError):
        raise HTTPException(401, "invalid refresh token")
    if db.get(User, user_uuid) is None:
        raise HTTPException(401, "invalid refresh token")
    if sid:
        session = get_active_session(db, sid, uid)
        if session is None:
            raise HTTPException(401, "session expired or revoked")
        refresh_user_session(db, session)
        sid_str = str(session.id)
        return {
            "access_token": create_access_token(uid, sid=sid_str),
            "refresh_token": create_refresh_token(uid, sid=sid_str),
            "token_type": "bearer",
        }
    return {"access_token": create_access_token(uid), "token_type": "bearer"}


@router.post("/register")
@limiter.limit("30/minute")
def register(request: Request, body: RegisterBody, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    if len(body.password) < 8:
        raise HTTPException(422, "password must be at least 8 characters")
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "email already registered")
    user = User(email=email, name=body.name, password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # Hai request đăng ký cùng email chạy song song: unique constraint
        # chặn ở DB thay vì tạo user trùng.
        db.rollback()
        raise HTTPException(409, "email already registered")
    db.refresh(user)
    return _auth_payload(user, request, body, db)


def _fail_key(email: str, client_ip: str = "") -> str:
    # Gộp email + IP client: kẻ xấu không thể khoá tài khoản nạn nhân trên
    # toàn hệ thống chỉ bằng cách spam sai mật khẩu từ IP của mình.
    h = hashlib.sha256(f"{email}|{client_ip}".encode()).hexdigest()[:32]
    return f"auth:fail:{h}"


@router.post("/login")
@limiter.limit("30/minute")
def login(request: Request, body: LoginBody, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    fail_key = _fail_key(email, _client_key(request))
    try:
        fails = int(raw_get(fail_key) or 0)
    except ValueError:
        fails = 0
    if fails >= LOGIN_FAIL_LIMIT:
        raise HTTPException(429, "too many failed attempts, thử lại sau")
    user = db.query(User).filter(User.email == email).first()
    stored_hash = user.password_hash if user else None
    if not stored_hash:
        # Email không tồn tại (hoặc tài khoản chỉ có Google): vẫn chạy PBKDF2
        # dummy để thời gian phản hồi không lộ email nào đã đăng ký.
        dummy_verify(body.password)
        ok = False
    else:
        ok = verify_password(body.password, stored_hash)
    if not ok:
        raw_incr(fail_key, LOGIN_FAIL_WINDOW_SECONDS)
        raise HTTPException(401, "invalid email or password")
    raw_delete(fail_key)
    return _auth_payload(user, request, body, db)


@router.post("/google")
@limiter.limit("30/minute")
def google(request: Request, body: GoogleBody, db: Session = Depends(get_db)):
    # Tokeninfo là round-trip ra Google (timeout 10s): cache claims hợp lệ
    # theo hash id_token để các lần login lại trong TTL không gọi mạng.
    token_cache_key = google_token_cache_key(body.id_token)
    claims = cache_get(token_cache_key)
    if isinstance(claims, dict) and claims.get("exp") is not None:
        try:
            if float(claims["exp"]) < time.time():
                claims = None
        except (TypeError, ValueError):
            claims = None
    if not isinstance(claims, dict):
        try:
            resp = httpx.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": body.id_token},
                timeout=10,
            )
            data = resp.json()
            claims = data if isinstance(data, dict) else {}
        except Exception:
            raise HTTPException(502, "google verification failed")
        if resp.status_code != 200 or "sub" not in claims:
            raise HTTPException(401, f"invalid google token: {claims.get('error_description', 'unknown')}")
        if isinstance(claims, dict):
            cache_set(token_cache_key, claims, ttl=GOOGLE_TOKEN_CACHE_TTL)
    try:
        allowed = google_client_ids()
    except GoogleConfigError:
        log.exception("google client config lỗi")
        raise HTTPException(503, "Google sign-in chưa được cấu hình")
    if not allowed:
        raise HTTPException(503, "Google sign-in chưa được cấu hình")
    if claims.get("aud") not in allowed:
        raise HTTPException(401, "google token audience mismatch")
    verified = claims.get("email_verified")
    if not (verified is True or str(verified).lower() == "true"):
        raise HTTPException(401, "google email not verified")
    email = (claims.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(401, "google account has no email")
    sub = str(claims["sub"])
    user = db.query(User).filter(User.google_sub == sub).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
    if not user:
        name = (claims.get("name") or None)
        user = User(email=email, name=(str(name)[:120] if name else None), google_sub=sub)
        db.add(user)
    elif user.google_sub and user.google_sub != sub:
        raise HTTPException(409, "email đã liên kết với tài khoản Google khác")
    elif not user.google_sub:
        # Không tự động liên kết Google vào tài khoản mật khẩu đã có
        # (tránh chiếm tài khoản qua email trùng).
        if user.password_hash:
            raise HTTPException(409, "email đã có tài khoản mật khẩu, hãy đăng nhập bằng mật khẩu")
        user.google_sub = sub
        if not user.name and claims.get("name"):
            user.name = str(claims.get("name"))[:120]
    db.commit()
    db.refresh(user)
    return _auth_payload(user, request, body, db)


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _send_reset_email(email: str, code: str) -> None:
    # Chạy trong BackgroundTasks: SMTP có timeout 15s, không giữ request.
    try:
        send_reset_code(email, code)
    except MailNotConfigured:
        log.warning("SMTP chưa cấu hình, bỏ qua gửi mã đặt lại mật khẩu")
    except Exception:
        log.exception("gửi email đặt lại mật khẩu thất bại")


@router.post("/forgot")
@limiter.limit("10/minute")
def forgot(request: Request, body: ForgotBody, background: BackgroundTasks,
           db: Session = Depends(get_db)):
    # SMTP chưa cấu hình (và không phải hàm gửi được thay trong test)
    # -> 503 cho mọi email, không lộ email nào đã đăng ký.
    if send_reset_code is mailer_mod.send_reset_code and not mailer_mod.smtp_configured():
        raise HTTPException(503, "email chưa cấu hình, liên hệ quản trị viên")
    # Luôn 200 như nhau cho email tồn tại/không tồn tại.
    email = body.email.lower().strip()
    now = datetime.now(timezone.utc)
    user = db.query(User).filter(User.email == email).first()
    if not user:
        # Dummy PBKDF2 cùng chi phí với hash_password(code) bên dưới để thời
        # gian phản hồi không lộ email có tồn tại hay không.
        dummy_verify(body.email)
        return {"ok": True}
    recent = (
        db.query(PasswordReset)
        .filter(
            PasswordReset.user_id == user.id,
            PasswordReset.created_at > now - timedelta(seconds=RESET_COOLDOWN_SECONDS),
        )
        .first()
    )
    if recent:
        dummy_verify(body.email)
        return {"ok": True}
    code = f"{secrets.randbelow(900000) + 100000:06d}"
    db.add(PasswordReset(
        user_id=user.id,
        code_hash=hash_password(code),
        expires_at=now + timedelta(minutes=RESET_CODE_TTL_MINUTES),
        attempts=0,
        created_at=now,
    ))
    db.commit()
    background.add_task(_send_reset_email, email, code)
    return {"ok": True}


@router.post("/reset")
@limiter.limit("10/minute")
def reset_password(request: Request, body: ResetBody, db: Session = Depends(get_db)):
    if len(body.new_password) < 8:
        raise HTTPException(422, "password must be at least 8 characters")
    email = body.email.lower().strip()
    now = datetime.now(timezone.utc)
    user = db.query(User).filter(User.email == email).first()
    reset = None
    if user:
        reset = (
            db.query(PasswordReset)
            .filter(PasswordReset.user_id == user.id,
                    PasswordReset.used_at.is_(None))
            .order_by(PasswordReset.created_at.desc())
            .first()
        )

    def _fail() -> None:
        if reset:
            reset.attempts += 1
            db.commit()
        raise HTTPException(401, "invalid or expired code")

    if not user or not reset:
        raise HTTPException(401, "invalid or expired code")
    if _aware(reset.expires_at) < now:
        _fail()
    if reset.attempts >= RESET_CODE_MAX_ATTEMPTS:
        _fail()
    if not verify_password(body.code.strip(), reset.code_hash):
        _fail()
    user.password_hash = hash_password(body.new_password)
    reset.used_at = now
    db.execute(
        update(UserSession)
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(revoked_at=now, revoked_reason="password_reset")
    )
    db.commit()
    revoke_user_tokens(str(user.id))
    return {"ok": True}
