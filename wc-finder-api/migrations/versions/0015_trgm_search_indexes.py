"""add pg_trgm GIN indexes for toilet text search fallback

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-17
"""
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Fallback ILIKE '%q%' khi Elasticsearch tắt/lỗi: trước đây full table
    # scan. Trigram GIN tăng tốc ILIKE có wildcard đầu.
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_toilets_name_trgm "
        "ON toilets USING gin (name gin_trgm_ops)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_toilets_address_trgm "
        "ON toilets USING gin (address gin_trgm_ops)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_toilets_address_trgm")
    op.execute("DROP INDEX IF EXISTS ix_toilets_name_trgm")
