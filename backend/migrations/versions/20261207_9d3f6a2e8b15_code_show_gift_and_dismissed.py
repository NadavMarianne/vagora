"""code show_gift and dismissed: hide a gift's amount until it's opened, and clear old codes

Revision ID: 9d3f6a2e8b15
Revises: 5e2b8c1d9a47
Create Date: 2026-12-07 22:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "9d3f6a2e8b15"
down_revision: str | None = "5e2b8c1d9a47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "invite_codes", sa.Column("show_gift", sa.Boolean(), server_default="true", nullable=False)
    )
    op.add_column(
        "invite_codes", sa.Column("dismissed", sa.Boolean(), server_default="false", nullable=False)
    )
    # Codes cancelled so far are already gone from the list.
    op.execute("UPDATE invite_codes SET dismissed = true WHERE status = 'cancelled'")


def downgrade() -> None:
    op.drop_column("invite_codes", "dismissed")
    op.drop_column("invite_codes", "show_gift")
