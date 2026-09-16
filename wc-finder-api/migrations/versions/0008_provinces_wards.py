"""create provinces + wards tables (open-api.vn v2 lookup)

Revision ID: 0008
Revises: 0007
Create Date: 2026-09-16
"""
from alembic import op
import sqlalchemy as sa

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "provinces",
        sa.Column("code", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("codename", sa.String(255), nullable=True),
        sa.Column("division_type", sa.String(100), nullable=True),
        sa.Column("phone_code", sa.Integer, nullable=True),
    )
    op.create_table(
        "wards",
        sa.Column("code", sa.Integer, primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("codename", sa.String(255), nullable=True),
        sa.Column("division_type", sa.String(100), nullable=True),
        sa.Column("province_code", sa.Integer, sa.ForeignKey("provinces.code"), nullable=False),
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_wards_province ON wards(province_code);")
    op.execute("CREATE INDEX IF NOT EXISTS idx_provinces_name ON provinces(name);")
    op.execute("CREATE INDEX IF NOT EXISTS idx_wards_name ON wards(name);")


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_wards_name;")
    op.execute("DROP INDEX IF EXISTS idx_provinces_name;")
    op.execute("DROP INDEX IF EXISTS idx_wards_province;")
    op.drop_table("wards")
    op.drop_table("provinces")
