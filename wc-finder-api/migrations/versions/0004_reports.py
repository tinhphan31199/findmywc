"""create reports table

Revision ID: 0004
Revises: 0003
Create Date: 2026-09-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "reports",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("toilet_id", sa.dialects.postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("type", sa.String(30), nullable=False),
        sa.Column("comment", sa.Text, nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("idx_reports_toilet", "reports", ["toilet_id"])


def downgrade() -> None:
    op.drop_index("idx_reports_toilet", table_name="reports")
    op.drop_table("reports")
