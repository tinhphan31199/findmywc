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
    toilet_type: str | None = None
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


class AiScanRequest(BaseModel):
    location: str = Field(min_length=2, max_length=300)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    limit: int = Field(default=10, ge=1, le=20)


class AiScannedToilet(BaseModel):
    id: UUID | None = None
    name: str | None = None
    address: str | None = None
    opening_hours: str | None = None
    description: str | None = None
    coordinates: list[float] | None = None


class AiScanResponse(BaseModel):
    location: str
    model: str | None = None
    items: list[AiScannedToilet]
    total: int
    saved: int = 0
    skipped: int = 0
    geocoded: int = 0
    raw_text: str | None = None
