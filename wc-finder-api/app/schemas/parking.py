from typing import Literal

from pydantic import BaseModel, Field, field_validator

ParkingKind = Literal["motorbike", "car", "mixed"]
ParkingStatus = Literal["ACTIVE", "HIDDEN"]


class ParkingCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    address: str | None = Field(default=None, max_length=2000)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    kind: ParkingKind = "mixed"
    fee: bool | None = None
    covered: bool | None = None
    capacity: int | None = Field(default=None, ge=1, le=100000)
    source: str | None = Field(default=None, max_length=50)
    source_id: str | None = Field(default=None, max_length=255)
    status: ParkingStatus | None = None
    created_by: str | None = Field(default=None, max_length=255)

    model_config = {"extra": "forbid"}

    @field_validator("name")
    @classmethod
    def _name_trim(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("name không được rỗng")
        return v

    @field_validator("address", "source", "source_id", "created_by")
    @classmethod
    def _optional_trim(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip() or None
