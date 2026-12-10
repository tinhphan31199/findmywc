"""add opening_time/closing_time to toilets

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-10
"""
from alembic import op
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("toilets", sa.Column("opening_time", sa.String(length=5), nullable=True))
    op.add_column("toilets", sa.Column("closing_time", sa.String(length=5), nullable=True))


def downgrade() -> None:
    op.drop_column("toilets", "closing_time")
    op.drop_column("toilets", "opening_time")
