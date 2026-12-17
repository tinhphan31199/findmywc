from enum import Enum
from pydantic import BaseModel, Field
from uuid import UUID


class ToiletType(str, Enum):
    PUBLIC = "PUBLIC"
    MALL = "MALL"
    RESTAURANT = "RESTAURANT"
    CAFE = "CAFE"
    CONVENIENCE_STORE = "CONVENIENCE_STORE"
    GAS_STATION = "GAS_STATION"
    TRANSPORT = "TRANSPORT"
    PARK = "PARK"
    HOSPITAL = "HOSPITAL"
    OTHER = "OTHER"


class ToiletGender(str, Enum):
    MALE = "MALE"
    FEMALE = "FEMALE"
    UNISEX = "UNISEX"


class ToiletFeatures(BaseModel):
    male: bool | None = None
    female: bool | None = None
    wheelchair: bool | None = None
    baby_changing: bool | None = None
    bidet: bool | None = None
    shower: bool | None = None

    model_config = {"extra": "forbid"}


class ToiletCreate(BaseModel):
    name: str | None = Field(default=None, max_length=255)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    address: str | None = Field(default=None, max_length=2000)
    type: ToiletType | None = None
    gender: ToiletGender | str | None = None
    is_free: bool | None = None
    features: ToiletFeatures | None = None
    # Khung giờ đóng/mở dạng "HH:MM-HH:MM" (vd "07:00-22:00") hoặc "24/7".
    # search_service.is_open_now parse được cả range qua đêm.
    opening_hours: str | None = Field(default=None, max_length=100)
    opening_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    closing_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    is_open_24h: bool | None = None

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
    opening_time: str | None = None
    closing_time: str | None = None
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
    dropped_far: int = 0
    raw_text: str | None = None


class AiScanJobAccepted(BaseModel):
    job_id: str
    status: str = "queued"


class AiScanJob(BaseModel):
    job_id: str
    status: str  # queued | running | done | failed
    location: str
    model: str | None = None
    items: list[AiScannedToilet] = Field(default_factory=list)
    total: int = 0
    saved: int = 0
    skipped: int = 0
    geocoded: int = 0
    dropped_far: int = 0
    error: str | None = None
