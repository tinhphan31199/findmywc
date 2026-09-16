"""link photos to the review they were attached to

Revision ID: 0011
Revises: 0010
Create Date: 2026-09-16
"""
from alembic import op
import sqlalchemy as sa

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("toilet_photos", sa.Column("review_id", sa.dialects.postgresql.UUID(as_uuid=True), nullable=True))
    op.create_index("idx_photos_review", "toilet_photos", ["review_id"])


def downgrade() -> None:
    op.drop_index("idx_photos_review", table_name="toilet_photos")
    op.drop_column("toilet_photos", "review_id")
