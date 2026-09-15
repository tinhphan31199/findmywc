from pydantic import BaseModel, Field
from uuid import UUID

class ToiletCreate(BaseModel):
    name: str | None = None
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    address: str | None = None
    type: str | None = None
    gender: str | None = None
    is_free: bool | None = None
    features: dict | None = None

class NearbyItem(BaseModel):
    id: UUID
    name: str | None
    latitude: float
    longitude: float
    distance_meters: float
    walking_minutes: float
    is_free: bool | None
    open_now: bool | None
    rating: float | None
    verification_status: str

class NearbyResponse(BaseModel):
    items: list[NearbyItem]
    total: int
