import uuid

from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User


def get_current_registered_user(
    user_id: str = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Tài khoản đã đăng ký thật (có hàng trong bảng users).

    Token ẩn danh (device id, uuid5 không có trong DB) bị từ chối 403;
    thiếu/sai token đã được get_current_user trả 401.
    """
    try:
        uid = uuid.UUID(str(user_id))
    except (ValueError, AttributeError):
        raise HTTPException(403, "login required")
    user = db.get(User, uid)
    if user is None:
        raise HTTPException(403, "login required")
    return user
