import re

from pydantic import BaseModel, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _norm_email(v: str) -> str:
    v = (v or "").strip().lower()
    if len(v) > 254 or not _EMAIL_RE.match(v):
        raise ValueError("email không hợp lệ")
    return v


class DeviceBody(BaseModel):
    device_id: str = Field(min_length=8, max_length=128)


class DeviceMeta(BaseModel):
    device_id: str | None = Field(default=None, max_length=128)
    device_name: str | None = Field(default=None, max_length=120)
    platform: str | None = Field(default=None, max_length=32)
    app_version: str | None = Field(default=None, max_length=40)


class RegisterBody(DeviceMeta):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)
    name: str | None = Field(default=None, max_length=120)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return _norm_email(v)


class LoginBody(DeviceMeta):
    # Không đặt min_length để tài khoản cũ (mật khẩu 6-7 ký tự) vẫn đăng nhập được.
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return _norm_email(v)


class GoogleBody(DeviceMeta):
    id_token: str = Field(min_length=1, max_length=4096)


class SessionHeartbeatBody(DeviceMeta):
    in_app: bool | None = None


class ForgotBody(BaseModel):
    email: str = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return _norm_email(v)


class ResetBody(BaseModel):
    email: str = Field(max_length=254)
    code: str = Field(min_length=1, max_length=12)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return _norm_email(v)


class RefreshBody(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=4096)
