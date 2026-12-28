"""create parkings table for storing parking lots

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-28
"""
from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS parkings (
            id uuid PRIMARY KEY,
            name varchar(255) NOT NULL,
            address text,
            latitude double precision NOT NULL,
            longitude double precision NOT NULL,
            kind varchar(20) NOT NULL DEFAULT 'mixed',
            fee boolean,
            covered boolean,
            capacity integer,
            source varchar(50) NOT NULL DEFAULT 'COMMUNITY',
            source_id varchar(255),
            status varchar(30) NOT NULL DEFAULT 'ACTIVE',
            created_by varchar(255),
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_parkings_latitude CHECK (latitude >= -90 AND latitude <= 90),
            CONSTRAINT ck_parkings_longitude CHECK (longitude >= -180 AND longitude <= 180),
            CONSTRAINT ck_parkings_kind CHECK (kind IN ('motorbike', 'car', 'mixed')),
            CONSTRAINT ck_parkings_capacity CHECK (capacity IS NULL OR capacity > 0)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_parkings_location "
        "ON parkings (latitude, longitude)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_parkings_location")
    op.execute("DROP TABLE IF EXISTS parkings")
