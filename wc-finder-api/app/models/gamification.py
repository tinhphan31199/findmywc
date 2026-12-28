import uuid
from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class ContributionEvent(Base):
    __tablename__ = "contribution_events"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "action", "toilet_id",
            name="uq_contribution_events_user_action_toilet",
        ),
        Index("idx_contribution_events_user", "user_id"),
        Index("idx_contribution_events_province", "province_code"),
        Index("idx_contribution_events_created", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    action: Mapped[str] = mapped_column(String(30), nullable=False)
    points: Mapped[int] = mapped_column(Integer, nullable=False)
    toilet_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False)
    province_code: Mapped[int] = mapped_column(Integer, nullable=True)
    province_name: Mapped[str] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class ToiletVerification(Base):
    __tablename__ = "toilet_verifications"
    __table_args__ = (
        UniqueConstraint(
            "toilet_id", "user_id", name="uq_toilet_verifications_toilet_user"),
        Index("idx_toilet_verifications_toilet", "toilet_id"),
        Index("idx_toilet_verifications_user", "user_id"),
    )
    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    toilet_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
