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
    ward: str | None = Field(default=None, max_length=255)
    landmarks: str | None = Field(default=None, max_length=2000)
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
    ward: str | None = Field(default=None, max_length=255)
    landmarks: str | None = Field(default=None, max_length=2000)
    content: str | None = Field(default=None, max_length=5000)
    type: ToiletType | None = None
    gender: ToiletGender | str | None = None
    is_free: bool | None = None
    has_parking: bool | None = None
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
    address: str | None = None
    ward: str | None = None
    landmarks: str | None = None
    latitude: float
    longitude: float
    distance_meters: float
    walking_minutes: float
    is_free: bool | None
    open_now: bool | None
    rating: float | None
    review_count: int | None = None
    verification_status: str


class ResolvedPlace(BaseModel):
    name: str
    address: str | None = None
    latitude: float
    longitude: float
    source: str | None = None


class NearbyResponse(BaseModel):
    items: list[NearbyItem]
    total: int
    place: ResolvedPlace | None = None
    places: list[ResolvedPlace] | None = None


# --- AI Search (Gemini Nano on-device) ---
# SPEC §3.4 + §4: model chỉ được phân tích câu chữ, không được quyết định tọa độ.
# AiSearchCriteria cố ý không khai báo latitude/longitude và đặt extra="ignore"
# nên mọi key model tự thêm bị bỏ ngay tại parse; server vẫn là nơi chốt giá trị
# hợp lệ (services/ai_search_service.normalize_criteria).
class AiSearchCriteria(BaseModel):
    model_config = {"extra": "ignore", "populate_by_name": True}

    is_free: bool | None = Field(default=None, alias="isFree")
    open_now: bool | None = Field(default=None, alias="openNow")
    wheelchair: bool | None = None
    # Không đặt ge/le: Nano hay trả 0.5/50000, server clamp rồi ghi vào ignored
    # vẫn còn kết quả tìm — 422 sẽ mất luôn lượt tìm của user.
    radius: float | None = None
    facilities: list[str] = Field(default_factory=list, max_length=12)
    toilet_type: str | None = Field(default=None, alias="toiletType", max_length=64)
    query: str | None = Field(default=None, max_length=200)
    sort_by: str | None = Field(default=None, alias="sortBy", max_length=32)

    @field_validator("facilities", mode="before")
    @classmethod
    def _facilities_to_list(cls, value):
        """Nano có thể trả chuỗi đơn thay vì mảng; object/None thì bỏ."""
        if value is None:
            return []
        if isinstance(value, str):
            return [value]
        if isinstance(value, (list, tuple, set)):
            return [str(v) for v in value if isinstance(v, (str, int, float, bool))]
        return []

    @field_validator("toilet_type", "query", "sort_by", mode="before")
    @classmethod
    def _scalar_to_clean_text(cls, value):
        if value is None or isinstance(value, (str, int, float, bool)):
            return None if value is None else str(value)
        return None


class AiSearchLocation(BaseModel):
    """Origin do client gửi kèm fix định vị thật — tâm tìm duy nhất được tin."""

    model_config = {"extra": "ignore"}

    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class AiSearchRequest(BaseModel):
    model_config = {"extra": "ignore", "populate_by_name": True}

    criteria: AiSearchCriteria = Field(default_factory=AiSearchCriteria)
    location: AiSearchLocation
    # Vị trí GPS hiện tại của người dùng (nếu app có fix); ưu tiên dùng làm tâm
    # tìm để kết quả gần người dùng nhất, không bao giờ lấy từ output model.
    current_location: AiSearchLocation | None = Field(default=None, alias="currentLocation")
    limit: int = Field(default=20, ge=1, le=50)
