"""create user_sessions table for mobile login session tracking

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-28
"""
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS user_sessions (
            id uuid PRIMARY KEY,
            user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            device_id varchar(128),
            device_name varchar(120),
            platform varchar(32),
            app_version varchar(40),
            ip varchar(100),
            user_agent text,
            created_at timestamptz NOT NULL DEFAULT now(),
            last_seen_at timestamptz NOT NULL DEFAULT now(),
            expires_at timestamptz NOT NULL,
            revoked_at timestamptz,
            revoked_reason varchar(64),
            revoked_by varchar(255)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_user_sessions_user "
        "ON user_sessions (user_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_user_sessions_active "
        "ON user_sessions (revoked_at, expires_at)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_user_sessions_last_seen "
        "ON user_sessions (last_seen_at DESC)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS user_sessions")
