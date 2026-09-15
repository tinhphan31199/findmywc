"""create toilets table with postgis location

Revision ID: 0001
Revises:
Create Date: 2026-09-15
"""
from alembic import op
import sqlalchemy as sa
from geoalchemy2 import Geography

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis;")
    op.create_table(
        "toilets",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("name", sa.String(255), nullable=True),
        sa.Column("location", Geography("POINT", 4326), nullable=False),
        sa.Column("address", sa.Text, nullable=True),
        sa.Column("source", sa.String(50), nullable=False, server_default="COMMUNITY"),
        sa.Column("source_id", sa.String(255), nullable=True),
        sa.Column("toilet_type", sa.String(50), nullable=True),
        sa.Column("gender", sa.String(30), nullable=True),
        sa.Column("is_free", sa.Boolean, nullable=True),
        sa.Column("is_open_24h", sa.Boolean, nullable=True),
        sa.Column("opening_hours", sa.Text, nullable=True),
        sa.Column("wheelchair", sa.Boolean, nullable=True),
        sa.Column("baby_changing", sa.Boolean, nullable=True),
        sa.Column("bidet", sa.Boolean, nullable=True),
        sa.Column("shower", sa.Boolean, nullable=True),
        sa.Column("rating", sa.Numeric(3, 2), nullable=True),
        sa.Column("review_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("verification_status", sa.String(30), nullable=False, server_default="UNVERIFIED"),
        sa.Column("status", sa.String(30), nullable=False, server_default="ACTIVE"),
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_toilets_location ON toilets USING GIST(location);")


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_toilets_location;")
    op.drop_table("toilets")
