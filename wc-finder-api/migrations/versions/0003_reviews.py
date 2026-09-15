"""create reviews table

Revision ID: 0003
Revises: 0002
Create Date: 2026-09-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "reviews",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("toilet_id", sa.dialects.postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("rating", sa.Integer, nullable=False),
        sa.Column("cleanliness", sa.Integer, nullable=True),
        sa.Column("comment", sa.Text, nullable=True),
        sa.Column("visited_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("idx_reviews_toilet", "reviews", ["toilet_id"])


def downgrade() -> None:
    op.drop_index("idx_reviews_toilet", table_name="reviews")
    op.drop_table("reviews")
