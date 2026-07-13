"""add refresh token family rotation metadata

Revision ID: 20260713_0015
Revises: 20260629_0014
Create Date: 2026-07-13 16:55:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import mysql

revision: str = "20260713_0015"
down_revision: str | None = "20260629_0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def bigint_unsigned():
    return sa.BigInteger().with_variant(mysql.BIGINT(unsigned=True), "mysql")


def upgrade() -> None:
    op.add_column(
        "refresh_tokens",
        sa.Column("family_id", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "refresh_tokens",
        sa.Column("parent_token_id", bigint_unsigned(), nullable=True),
    )
    op.add_column(
        "refresh_tokens",
        sa.Column("revocation_reason", sa.String(length=32), nullable=True),
    )
    op.execute(
        sa.text(
            "UPDATE refresh_tokens "
            "SET family_id = token_hash "
            "WHERE family_id IS NULL",
        ),
    )
    op.alter_column(
        "refresh_tokens",
        "family_id",
        existing_type=sa.String(length=64),
        nullable=False,
    )
    op.create_index(
        "idx_refresh_tokens_family",
        "refresh_tokens",
        ["family_id"],
        unique=False,
    )
    op.create_index(
        "idx_refresh_tokens_parent",
        "refresh_tokens",
        ["parent_token_id"],
        unique=False,
    )
    op.create_foreign_key(
        op.f("fk_refresh_tokens_parent_token_id_refresh_tokens"),
        "refresh_tokens",
        "refresh_tokens",
        ["parent_token_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_refresh_tokens_parent_token_id_refresh_tokens"),
        "refresh_tokens",
        type_="foreignkey",
    )
    op.drop_index("idx_refresh_tokens_parent", table_name="refresh_tokens")
    op.drop_index("idx_refresh_tokens_family", table_name="refresh_tokens")
    op.drop_column("refresh_tokens", "revocation_reason")
    op.drop_column("refresh_tokens", "parent_token_id")
    op.drop_column("refresh_tokens", "family_id")
