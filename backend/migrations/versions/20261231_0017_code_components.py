"""add shared code_components table

Revision ID: 20261231_0017
Revises: 20261231_0016
Create Date: 2026-12-31 22:10:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import mysql

revision: str = "20261231_0017"
down_revision: str | None = "20261231_0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def bigint_unsigned():
    return sa.BigInteger().with_variant(mysql.BIGINT(unsigned=True), "mysql")


def pk_bigint_unsigned():
    return (
        sa.BigInteger()
        .with_variant(mysql.BIGINT(unsigned=True), "mysql")
        .with_variant(sa.Integer(), "sqlite")
    )


def datetime_6():
    return sa.DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql")


def long_text():
    return sa.Text().with_variant(mysql.LONGTEXT(), "mysql")


def timestamp_default() -> sa.TextClause:
    dialect_name = op.get_context().dialect.name
    if dialect_name == "mysql":
        return sa.text("CURRENT_TIMESTAMP(6)")
    return sa.text("CURRENT_TIMESTAMP")


def upgrade() -> None:
    default_now = timestamp_default()
    op.create_table(
        "code_components",
        sa.Column("id", pk_bigint_unsigned(), autoincrement=True, nullable=False),
        sa.Column("key", sa.String(length=48), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=True),
        sa.Column("category", sa.String(length=64), nullable=True),
        sa.Column(
            "chrome",
            sa.String(length=16),
            nullable=False,
            server_default="card",
        ),
        sa.Column("payload_json", long_text(), nullable=False),
        sa.Column("author_id", bigint_unsigned(), nullable=False),
        sa.Column(
            "created_at",
            datetime_6(),
            server_default=default_now,
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            datetime_6(),
            server_default=default_now,
            nullable=False,
        ),
        sa.Column("deleted_at", datetime_6(), nullable=True),
        sa.ForeignKeyConstraint(
            ["author_id"],
            ["users.id"],
            name=op.f("fk_code_components_author_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_code_components")),
        sa.UniqueConstraint("key", name=op.f("uq_code_components_key")),
    )
    op.create_index(
        "idx_code_components_deleted_updated",
        "code_components",
        ["deleted_at", "updated_at"],
        unique=False,
    )
    op.create_index(
        "idx_code_components_category",
        "code_components",
        ["category"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("idx_code_components_category", table_name="code_components")
    op.drop_index(
        "idx_code_components_deleted_updated",
        table_name="code_components",
    )
    op.drop_table("code_components")
