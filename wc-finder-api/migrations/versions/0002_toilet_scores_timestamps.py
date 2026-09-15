"""add cleanliness_score and timestamps to toilets

Revision ID: 0002
Revises: 0001
Create Date: 2026-09-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("toilets", sa.Column("cleanliness_score", sa.Numeric(3, 2), nullable=True))
    op.add_column("toilets", sa.Column("created_at", sa.DateTime, nullable=True))
    op.add_column("toilets", sa.Column("updated_at", sa.DateTime, nullable=True))
    op.add_column("toilets", sa.Column("last_verified_at", sa.DateTime, nullable=True))


def downgrade() -> None:
    op.drop_column("toilets", "last_verified_at")
    op.drop_column("toilets", "updated_at")
    op.drop_column("toilets", "created_at")
    op.drop_column("toilets", "cleanliness_score")
