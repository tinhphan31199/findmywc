"""add ward and landmarks context to toilets

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-28
"""
from alembic import op
import sqlalchemy as sa

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("toilets", sa.Column("ward", sa.String(255), nullable=True))
    op.add_column("toilets", sa.Column("landmarks", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("toilets", "landmarks")
    op.drop_column("toilets", "ward")
