from fastapi import APIRouter, BackgroundTasks, Query, Body, Depends, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from datetime import datetime, timedelta, timezone
import httpx
import logging
import secrets
import uuid
from app.core import mailer as mailer_mod
from app.core.cache import (
    GOOGLE_TOKEN_CACHE_TTL,
    cache_get,
    cache_set,
    google_token_cache_key,
)
from app.core.database import get_db
from app.core.google import GoogleConfigError, google_client_ids
from app.core.mailer import MailNotConfigured, send_reset_code
from app.core.passwords import hash_password, verify_password
from app.core.security import create_access_token, create_refresh_token, decode_token
from app.core.rate_limit import limiter
from app.models.user import User
from app.models.password_reset import PasswordReset
from app.schemas.auth import (
    DeviceBody,
    ForgotBody,
    GoogleBody,
    LoginBody,
    RefreshBody,
    RegisterBody,
    ResetBody,
)

RESET_CODE_TTL_MINUTES = 10
RESET_CODE_MAX_ATTEMPTS = 5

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
              device_id: str | None = Query(default=None),
              body: DeviceBody | None = Body(default=None)):
    did = (body.device_id if body and body.device_id else device_id)
    if not did:
        raise HTTPException(422, "device_id required")
    return _issue(did)


@router.post("/token")
@limiter.limit("30/minute")
def token(request: Request, body: DeviceBody):
    return _issue(body.device_id)


def _auth_payload(user: User) -> dict:
    uid = str(user.id)
    return {
        "access_token": create_access_token(uid),
        "refresh_token": create_refresh_token(uid),
        "token_type": "bearer",
        "user": {"id": uid, "email": user.email, "name": user.name},
    }


@router.post("/refresh")
@limiter.limit("30/minute")
def refresh(request: Request, body: RefreshBody):
    try:
        uid = decode_token(body.refresh_token, expect_typ="refresh")
    except Exception:
        raise HTTPException(401, "invalid refresh token")
    return {"access_token": create_access_token(uid), "token_type": "bearer"}


@router.post("/register")
@limiter.limit("30/minute")
def register(request: Request, body: RegisterBody, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    if len(body.password) < 6:
        raise HTTPException(422, "password must be at least 6 characters")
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
    return _auth_payload(user)


@router.post("/login")
@limiter.limit("30/minute")
def login(request: Request, body: LoginBody, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not user.password_hash or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "invalid email or password")
    return _auth_payload(user)


@router.post("/google")
@limiter.limit("30/minute")
def google(request: Request, body: GoogleBody, db: Session = Depends(get_db)):
    # Tokeninfo là round-trip ra Google (timeout 10s): cache claims hợp lệ
    # theo hash id_token để các lần login lại trong TTL không gọi mạng.
    token_cache_key = google_token_cache_key(body.id_token)
    claims = cache_get(token_cache_key)
    if not isinstance(claims, dict):
        try:
            resp = httpx.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": body.id_token},
                timeout=10,
            )
            claims = resp.json()
        except Exception:
            raise HTTPException(502, "google verification failed")
        if resp.status_code != 200 or "sub" not in claims:
            raise HTTPException(401, f"invalid google token: {claims.get('error_description', 'unknown')}")
        if isinstance(claims, dict):
            cache_set(token_cache_key, claims, ttl=GOOGLE_TOKEN_CACHE_TTL)
    try:
        allowed = google_client_ids()
    except GoogleConfigError as e:
        raise HTTPException(500, str(e))
    if allowed and claims.get("aud") not in allowed:
        raise HTTPException(401, "google token audience mismatch")
    email = (claims.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(401, "google account has no email")
    user = db.query(User).filter(User.google_sub == claims["sub"]).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(email=email, name=claims.get("name"), google_sub=claims["sub"])
        db.add(user)
    elif not user.google_sub:
        user.google_sub = claims["sub"]
        if not user.name and claims.get("name"):
            user.name = claims["name"]
    db.commit()
    db.refresh(user)
    return _auth_payload(user)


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
    # Always 200 so attackers can't enumerate registered emails.
    email = body.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if user:
        code = f"{secrets.randbelow(900000) + 100000:06d}"
        now = datetime.now(timezone.utc)
        db.add(PasswordReset(
            user_id=user.id,
            code_hash=hash_password(code),
            expires_at=now + timedelta(minutes=RESET_CODE_TTL_MINUTES),
            attempts=0,
            created_at=now,
        ))
        db.commit()
        # SMTP chưa cấu hình (và không phải hàm gửi được thay trong test)
        # -> 503 ngay để người dùng biết mà liên hệ quản trị viên.
        if send_reset_code is mailer_mod.send_reset_code and not mailer_mod.smtp_configured():
            raise HTTPException(503, "email chưa cấu hình, liên hệ quản trị viên")
        background.add_task(_send_reset_email, email, code)
    return {"ok": True}


@router.post("/reset")
@limiter.limit("10/minute")
def reset_password(request: Request, body: ResetBody, db: Session = Depends(get_db)):
    if len(body.new_password) < 6:
        raise HTTPException(422, "password must be at least 6 characters")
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
    db.commit()
    return {"ok": True}
