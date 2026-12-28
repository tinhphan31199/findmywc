"""add in_app presence flag to user_sessions

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-28
"""
from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE user_sessions "
        "ADD COLUMN IF NOT EXISTS in_app boolean NOT NULL DEFAULT true"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE user_sessions DROP COLUMN IF EXISTS in_app")
