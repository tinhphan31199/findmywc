from fastapi import APIRouter
import uuid
from app.core.security import create_token
router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/anonymous")
def anonymous(device_id: str):
    uid = str(uuid.uuid5(uuid.NAMESPACE_DNS, device_id))
    return {"access_token": create_token(uid), "token_type": "bearer"}
