"""community contributor points, badges and verifications

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-28
"""
from alembic import op
import sqlalchemy as sa

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "contribution_events",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("action", sa.String(30), nullable=False),
        sa.Column("points", sa.Integer, nullable=False),
        sa.Column("toilet_id", sa.dialects.postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("province_code", sa.Integer, nullable=True),
        sa.Column("province_name", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "user_id", "action", "toilet_id",
            name="uq_contribution_events_user_action_toilet",
        ),
    )
    op.create_index(
        "idx_contribution_events_user", "contribution_events", ["user_id"])
    op.create_index(
        "idx_contribution_events_province", "contribution_events", ["province_code"])
    op.create_index(
        "idx_contribution_events_created", "contribution_events", ["created_at"])

    op.create_table(
        "toilet_verifications",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("toilet_id", sa.dialects.postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("toilets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "toilet_id", "user_id", name="uq_toilet_verifications_toilet_user"),
    )
    op.create_index(
        "idx_toilet_verifications_toilet", "toilet_verifications", ["toilet_id"])
    op.create_index(
        "idx_toilet_verifications_user", "toilet_verifications", ["user_id"])


def downgrade() -> None:
    op.drop_index("idx_toilet_verifications_user", table_name="toilet_verifications")
    op.drop_index("idx_toilet_verifications_toilet", table_name="toilet_verifications")
    op.drop_table("toilet_verifications")
    op.drop_index("idx_contribution_events_created", table_name="contribution_events")
    op.drop_index("idx_contribution_events_province", table_name="contribution_events")
    op.drop_index("idx_contribution_events_user", table_name="contribution_events")
    op.drop_table("contribution_events")
