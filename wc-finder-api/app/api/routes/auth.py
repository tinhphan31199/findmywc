from fastapi import APIRouter, Query, Body
from pydantic import BaseModel
import uuid
from fastapi import Request
from app.core.security import create_token
from app.core.rate_limit import limiter

router = APIRouter(prefix="/auth", tags=["auth"])


class DeviceBody(BaseModel):
    device_id: str


def _issue(device_id: str):
    uid = str(uuid.uuid5(uuid.NAMESPACE_DNS, device_id))
    return {"access_token": create_token(uid), "token_type": "bearer"}


@router.post("/anonymous")
@limiter.limit("30/minute")
def anonymous(request: Request,
              device_id: str | None = Query(default=None),
              body: DeviceBody | None = Body(default=None)):
    did = (body.device_id if body and body.device_id else device_id)
    if not did:
        from fastapi import HTTPException
        raise HTTPException(422, "device_id required")
    return _issue(did)


@router.post("/token")
@limiter.limit("30/minute")
def token(request: Request, body: DeviceBody):
    return _issue(body.device_id)
