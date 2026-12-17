"""add user/source indexes and review FK on toilet_photos

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-17
"""
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("idx_reviews_user", "reviews", ["user_id"])
    op.create_index("idx_photos_user", "toilet_photos", ["user_id"])
    op.create_index("idx_reports_user", "reports", ["user_id"])
    op.create_index("idx_toilets_source_source_id", "toilets", ["source", "source_id"])
    # 0011 thêm cột review_id nhưng thiếu FK (model khai báo ON DELETE SET
    # NULL). Dọn ảnh mồ côi trước để create_foreign_key không lỗi validate.
    op.execute(
        "UPDATE toilet_photos SET review_id = NULL "
        "WHERE review_id IS NOT NULL "
        "AND review_id NOT IN (SELECT id FROM reviews)"
    )
    op.create_foreign_key(
        "fk_photos_review", "toilet_photos", "reviews",
        ["review_id"], ["id"], ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_photos_review", "toilet_photos", type_="foreignkey")
    op.drop_index("idx_toilets_source_source_id", table_name="toilets")
    op.drop_index("idx_reports_user", table_name="reports")
    op.drop_index("idx_photos_user", table_name="toilet_photos")
    op.drop_index("idx_reviews_user", table_name="reviews")
