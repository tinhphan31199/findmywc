from datetime import datetime
from enum import Enum
from typing import Literal
from pydantic import BaseModel, Field, field_validator, model_validator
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


# --- API thêm/cập nhật toilet (không cần đăng nhập) ---
ToiletStatus = Literal["ACTIVE", "HIDDEN"]
VerificationStatus = Literal[
    "UNVERIFIED", "COMMUNITY_VERIFIED", "ADMIN_VERIFIED", "REPORTED", "CLOSED"
]
PhotoStatus = Literal["ACTIVE", "HIDDEN", "DELETED"]


class ToiletPhotoInput(BaseModel):
    """1 ảnh địa điểm (review_id NULL) hoặc ảnh thảo luận gắn với review."""
    id: UUID | None = None
    url: str = Field(min_length=1, max_length=2000)
    thumbnail_url: str | None = Field(default=None, max_length=2000)
    user_id: str | None = Field(default=None, max_length=255)
    status: PhotoStatus = "ACTIVE"
    created_at: datetime | None = None

    model_config = {"extra": "forbid"}

    @field_validator("url")
    @classmethod
    def _url_not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("url không được rỗng")
        return v

    @field_validator("thumbnail_url")
    @classmethod
    def _thumb_trim(cls, v: str | None) -> str | None:
        return v.strip() or None if v is not None else None

    @field_validator("user_id")
    @classmethod
    def _user_trim(cls, v: str | None) -> str | None:
        return v.strip() or None if v is not None else None


class ReviewInput(BaseModel):
    """1 đánh giá/thảo luận. Khớp review cũ theo id, hoặc theo user_id
    (user_name khi không có user_id -> user_id "google:<tên>")."""
    id: UUID | None = None
    user_id: str | None = Field(default=None, max_length=255)
    user_name: str | None = Field(default=None, max_length=248)
    rating: int = Field(ge=1, le=5)
    cleanliness: int | None = Field(default=None, ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)
    visited_at: datetime | None = None
    created_at: datetime | None = None
    # None/không gửi = giữ nguyên ảnh thảo luận hiện có; [] = xoá hết;
    # [...] = đồng bộ theo danh sách (khớp id, không có id thì khớp url).
    photos: list[ToiletPhotoInput] | None = None

    model_config = {"extra": "forbid"}

    @field_validator("user_id", "user_name")
    @classmethod
    def _user_trim(cls, v: str | None) -> str | None:
        return v.strip() or None if v is not None else None

    @field_validator("comment")
    @classmethod
    def _comment_trim(cls, v: str | None) -> str | None:
        return v.strip() or None if v is not None else None


class ToiletFields(BaseModel):
    """Các field toilet dùng chung cho thêm mới và cập nhật."""
    name: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=2000)
    content: str | None = Field(default=None, max_length=5000)
    type: ToiletType | None = None
    gender: ToiletGender | str | None = None
    is_free: bool | None = None
    features: ToiletFeatures | None = None
    opening_hours: str | None = Field(default=None, max_length=100)
    opening_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    closing_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    is_open_24h: bool | None = None
    source: str | None = Field(default=None, max_length=50)
    source_id: str | None = Field(default=None, max_length=255)
    status: ToiletStatus | None = None
    verification_status: VerificationStatus | None = None
    # Điểm tổng hợp ghi đè (vd số liệu Google Maps); nếu không truyền thì
    # rating/review_count/cleanliness_score tính lại từ danh sách reviews.
    rating: float | None = Field(default=None, ge=0, le=5)
    cleanliness_score: float | None = Field(default=None, ge=0, le=5)
    review_count: int | None = Field(default=None, ge=0)

    model_config = {"extra": "forbid"}


class ToiletCreateRequest(ToiletFields):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    created_by: str | None = Field(default=None, max_length=255)
    # None = không tạo; [...] = danh sách ban đầu (ảnh địa điểm / reviews).
    photos: list[ToiletPhotoInput] | None = None
    reviews: list[ReviewInput] | None = None


class ToiletUpdateRequest(ToiletFields):
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    # None/không gửi = giữ nguyên; [] = xoá hết; [...] = danh sách cuối cùng.
    photos: list[ToiletPhotoInput] | None = None
    reviews: list[ReviewInput] | None = None

    @model_validator(mode="after")
    def _check_update(self):
        fields = self.model_fields_set
        if ("latitude" in fields or "longitude" in fields) and (
            self.latitude is None or self.longitude is None
        ):
            raise ValueError("cần gửi cả latitude và longitude khi đổi vị trí")
        for f in ("status", "verification_status", "source"):
            if f in fields and getattr(self, f) is None:
                raise ValueError(f"{f} không được null")
        return self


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
