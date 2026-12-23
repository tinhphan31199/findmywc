"""one review per (toilet, user)

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-23
"""
from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

CONSTRAINT_NAME = "uq_reviews_toilet_user"


def upgrade() -> None:
    # Dọn review trùng (cùng user/toilet) trước khi thêm unique constraint:
    # giữ review mới nhất (created_at, tie-break id).
    op.execute(
        "DELETE FROM reviews a USING reviews b "
        "WHERE a.toilet_id = b.toilet_id AND a.user_id = b.user_id "
        "AND (a.created_at < b.created_at "
        "OR (a.created_at = b.created_at AND a.id < b.id))"
    )
    op.create_unique_constraint(CONSTRAINT_NAME, "reviews", ["toilet_id", "user_id"])


def downgrade() -> None:
    op.drop_constraint(CONSTRAINT_NAME, "reviews", type_="unique")
