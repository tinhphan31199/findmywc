"""add has_parking flag to toilets

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-29
"""
from alembic import op
import sqlalchemy as sa

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("toilets", sa.Column("has_parking", sa.Boolean(), nullable=True))


def downgrade() -> None:
    op.drop_column("toilets", "has_parking")
