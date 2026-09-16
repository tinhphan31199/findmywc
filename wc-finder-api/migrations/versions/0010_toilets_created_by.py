"""track who created a toilet (for contribution stats)

Revision ID: 0010
Revises: 0009
Create Date: 2026-09-16
"""
from alembic import op
import sqlalchemy as sa

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("toilets", sa.Column("created_by", sa.String(255), nullable=True))
    op.create_index("idx_toilets_created_by", "toilets", ["created_by"])


def downgrade() -> None:
    op.drop_index("idx_toilets_created_by", table_name="toilets")
    op.drop_column("toilets", "created_by")
