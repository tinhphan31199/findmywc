"""add lat/lng to provinces + wards (map fly-to)

Revision ID: 0009
Revises: 0008
Create Date: 2026-09-16
"""
from alembic import op
import sqlalchemy as sa

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("provinces", sa.Column("latitude", sa.Float, nullable=True))
    op.add_column("provinces", sa.Column("longitude", sa.Float, nullable=True))
    op.add_column("wards", sa.Column("latitude", sa.Float, nullable=True))
    op.add_column("wards", sa.Column("longitude", sa.Float, nullable=True))


def downgrade() -> None:
    op.drop_column("wards", "longitude")
    op.drop_column("wards", "latitude")
    op.drop_column("provinces", "longitude")
    op.drop_column("provinces", "latitude")
