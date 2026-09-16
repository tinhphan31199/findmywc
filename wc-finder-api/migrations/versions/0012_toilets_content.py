"""add content (place description) to toilets

Revision ID: 0012
Revises: 0011
Create Date: 2026-09-16
"""
from alembic import op
import sqlalchemy as sa

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("toilets", sa.Column("content", sa.Text, nullable=True))


def downgrade() -> None:
    op.drop_column("toilets", "content")
