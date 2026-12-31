"""add post content_mode and code embed json columns

Revision ID: 20261231_0016
Revises: 20260713_0015
Create Date: 2026-12-31 21:40:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import mysql

revision: str = "20261231_0016"
down_revision: str | None = "20260713_0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def long_text():
    return sa.Text().with_variant(mysql.LONGTEXT(), "mysql")


def upgrade() -> None:
    op.add_column(
        "posts",
        sa.Column(
            "content_mode",
            sa.String(length=16),
            nullable=False,
            server_default="markdown",
        ),
    )
    op.add_column(
        "posts",
        sa.Column("embeds_json", long_text(), nullable=True),
    )
    op.add_column(
        "posts",
        sa.Column("raw_doc_json", long_text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("posts", "raw_doc_json")
    op.drop_column("posts", "embeds_json")
    op.drop_column("posts", "content_mode")
