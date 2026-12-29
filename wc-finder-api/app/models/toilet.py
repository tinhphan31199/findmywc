import uuid
from sqlalchemy import String, Boolean, Numeric, Integer, DateTime, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from geoalchemy2 import Geography
from app.core.database import Base

class Toilet(Base):
    __tablename__ = "toilets"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=True)
    location = mapped_column(Geography("POINT", 4326), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=True)
    ward: Mapped[str] = mapped_column(String(255), nullable=True)
    landmarks: Mapped[str] = mapped_column(Text, nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(50), nullable=False, default="COMMUNITY")
    source_id: Mapped[str] = mapped_column(String(255), nullable=True)
    toilet_type: Mapped[str] = mapped_column(String(50), nullable=True)
    gender: Mapped[str] = mapped_column(String(30), nullable=True)
    is_free: Mapped[bool] = mapped_column(Boolean, nullable=True)
    is_open_24h: Mapped[bool] = mapped_column(Boolean, nullable=True)
    opening_hours: Mapped[str] = mapped_column(Text, nullable=True)
    opening_time: Mapped[str] = mapped_column(String(5), nullable=True)
    closing_time: Mapped[str] = mapped_column(String(5), nullable=True)
    wheelchair: Mapped[bool] = mapped_column(Boolean, nullable=True)
    baby_changing: Mapped[bool] = mapped_column(Boolean, nullable=True)
    bidet: Mapped[bool] = mapped_column(Boolean, nullable=True)
    shower: Mapped[bool] = mapped_column(Boolean, nullable=True)
    has_parking: Mapped[bool] = mapped_column(Boolean, nullable=True)
    rating: Mapped[float] = mapped_column(Numeric(3, 2), nullable=True)
    cleanliness_score: Mapped[float] = mapped_column(Numeric(3, 2), nullable=True)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    verification_status: Mapped[str] = mapped_column(String(30), default="UNVERIFIED")
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")
    created_by: Mapped[str] = mapped_column(String(255), nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime, nullable=True)
    updated_at: Mapped[DateTime] = mapped_column(DateTime, nullable=True)
    last_verified_at: Mapped[DateTime] = mapped_column(DateTime, nullable=True)
