from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import limiter, user_or_ip_key
from app.core.security import get_optional_user
from app.models.parking import Parking
from app.schemas.parking import ParkingCreateRequest

router = APIRouter(prefix="/parkings", tags=["parkings"])


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _parking_response(p: Parking) -> dict:
    return {
        "ok": True,
        "id": str(p.id),
        "name": p.name,
        "address": p.address,
        "latitude": p.latitude,
        "longitude": p.longitude,
        "kind": p.kind,
        "fee": p.fee,
        "covered": p.covered,
        "capacity": p.capacity,
        "source": p.source,
        "source_id": p.source_id,
        "status": p.status,
        "created_by": p.created_by,
        "created_at": _iso_utc(p.created_at),
        "updated_at": _iso_utc(p.updated_at),
    }


def _do_create(payload: ParkingCreateRequest, user_id: str | None, db: Session):
    now = datetime.now(timezone.utc)
    parking = Parking(
        name=payload.name,
        address=payload.address,
        latitude=payload.latitude,
        longitude=payload.longitude,
        kind=payload.kind,
        fee=payload.fee,
        covered=payload.covered,
        capacity=payload.capacity,
        source=payload.source or "COMMUNITY",
        source_id=payload.source_id,
        status=payload.status or "ACTIVE",
        created_by=payload.created_by or user_id or "api",
        created_at=now,
        updated_at=now,
    )
    db.add(parking)
    db.commit()
    db.refresh(parking)
    return JSONResponse(status_code=201, content=_parking_response(parking))


@router.post("", status_code=201)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
def create_parking(
    request: Request,
    payload: ParkingCreateRequest,
    user_id: str | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    return _do_create(payload, user_id, db)


@router.post("/", status_code=201, include_in_schema=False)
@limiter.limit("10/minute")
@limiter.limit("3/minute", key_func=user_or_ip_key)
def create_parking_slash(
    request: Request,
    payload: ParkingCreateRequest,
    user_id: str | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    return _do_create(payload, user_id, db)
