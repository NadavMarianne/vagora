"""code style: how the welcome moment looks, classic coins or a celebration

Revision ID: 3c7a5d9e1f24
Revises: 9d3f6a2e8b15
Create Date: 2026-12-09 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "3c7a5d9e1f24"
down_revision: str | None = "9d3f6a2e8b15"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "invite_codes",
        sa.Column("style", sa.String(length=20), server_default="classic", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("invite_codes", "style")
