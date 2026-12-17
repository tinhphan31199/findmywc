from pydantic import BaseModel


class DeviceBody(BaseModel):
    device_id: str


class RegisterBody(BaseModel):
    email: str
    password: str
    name: str | None = None


class LoginBody(BaseModel):
    email: str
    password: str


class GoogleBody(BaseModel):
    id_token: str


class ForgotBody(BaseModel):
    email: str


class ResetBody(BaseModel):
    email: str
    code: str
    new_password: str


class RefreshBody(BaseModel):
    refresh_token: str
