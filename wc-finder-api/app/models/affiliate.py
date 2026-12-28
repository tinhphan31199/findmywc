import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AffiliateCategory(Base):
    __tablename__ = "affiliate_categories"
    __table_args__ = (
        CheckConstraint(
            "status IN ('ACTIVE', 'HIDDEN')",
            name="ck_affiliate_categories_status",
        ),
        Index("idx_affiliate_categories_status", "status", "display_order"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    slug: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    display_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="ACTIVE", server_default="ACTIVE"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class AffiliateProvider(Base):
    __tablename__ = "affiliate_providers"
    __table_args__ = (
        CheckConstraint(
            "status IN ('ACTIVE', 'HIDDEN')",
            name="ck_affiliate_providers_status",
        ),
        Index("idx_affiliate_providers_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    slug: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    website_url: Mapped[str] = mapped_column(String(500), nullable=False)
    allowed_domains: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="ACTIVE", server_default="ACTIVE"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class AffiliateProduct(Base):
    __tablename__ = "affiliate_products"
    __table_args__ = (
        CheckConstraint(
            "status IN ('ACTIVE', 'HIDDEN')",
            name="ck_affiliate_products_status",
        ),
        CheckConstraint(
            "price_original IS NULL OR price_original >= 0",
            name="ck_affiliate_products_price_original",
        ),
        CheckConstraint(
            "price_sale IS NULL OR price_sale >= 0",
            name="ck_affiliate_products_price_sale",
        ),
        CheckConstraint(
            "price_original IS NULL OR price_sale IS NULL OR price_sale <= price_original",
            name="ck_affiliate_products_price_order",
        ),
        CheckConstraint(
            "commission_rate IS NULL OR (commission_rate >= 0 AND commission_rate <= 100)",
            name="ck_affiliate_products_commission",
        ),
        CheckConstraint(
            "starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at",
            name="ck_affiliate_products_window",
        ),
        Index("idx_affiliate_products_category", "category_id"),
        Index("idx_affiliate_products_provider", "provider_id"),
        Index("idx_affiliate_products_status", "status", "display_order"),
        Index("idx_affiliate_products_featured", "featured"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("affiliate_categories.id", ondelete="RESTRICT"),
        nullable=False,
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("affiliate_providers.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    short_description: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    affiliate_url: Mapped[str] = mapped_column(Text, nullable=False)
    price_original: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    price_sale: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    commission_rate: Mapped[float | None] = mapped_column(
        Numeric(5, 2), nullable=True
    )
    reason: Mapped[str] = mapped_column(String(300), nullable=False)
    cta_label: Mapped[str] = mapped_column(
        String(60), nullable=False, default="Xem ưu đãi", server_default="Xem ưu đãi"
    )
    featured: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    display_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="ACTIVE", server_default="ACTIVE"
    )
    starts_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    ends_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class AffiliateEvent(Base):
    __tablename__ = "affiliate_events"
    __table_args__ = (
        CheckConstraint(
            "event_type IN ('VIEW', 'CLICK')",
            name="ck_affiliate_events_type",
        ),
        Index("idx_affiliate_events_product_type", "product_id", "event_type"),
        Index("idx_affiliate_events_type_created", "event_type", "created_at"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("affiliate_products.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(20), nullable=False)
    user_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    source: Mapped[str | None] = mapped_column(String(60), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
