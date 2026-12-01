"""Add secure expiring report shares.

Revision ID: 20261128_p002
Revises: 20261127_p001
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261128_p002"
down_revision: str | None = "20261127_p001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "report_shares",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("document_id", sa.String(length=36), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=False),
        sa.Column("sections_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_accessed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash", name="uq_report_shares_token_hash"),
    )
    op.create_index(
        "ix_report_shares_project_created", "report_shares", ["project_id", "created_at"]
    )
    op.create_index(
        "ix_report_shares_document_created", "report_shares", ["document_id", "created_at"]
    )
    op.create_index("ix_report_shares_expires", "report_shares", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_report_shares_expires", table_name="report_shares")
    op.drop_index("ix_report_shares_document_created", table_name="report_shares")
    op.drop_index("ix_report_shares_project_created", table_name="report_shares")
    op.drop_table("report_shares")
