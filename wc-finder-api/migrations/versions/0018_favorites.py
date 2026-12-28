"""user favorites for offline-first mobile sync

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-28
"""
from alembic import op
import sqlalchemy as sa

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "favorites",
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("toilet_id", sa.dialects.postgresql.UUID(as_uuid=True),
                  nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["toilet_id"], ["toilets.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "toilet_id"),
    )
    op.create_index(
        "idx_favorites_user_created", "favorites", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("idx_favorites_user_created", table_name="favorites")
    op.drop_table("favorites")
