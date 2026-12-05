"""allowance validity ranges: several ranges with exact times, and specific dates and times

Replaces starts_on and ends_on with a list of ranges, and turns one-time schedules ("once")
into specific dates and times ("specific").

Revision ID: c4a9e1f3b7d2
Revises: 8b1e4c7d2f90
Create Date: 2026-12-05 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c4a9e1f3b7d2"
down_revision: str | None = "8b1e4c7d2f90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "allowances",
        sa.Column(
            "periods",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
    )
    # Valid days become one range, from the start of the first day to the end of the last.
    op.execute(
        """
        UPDATE allowances SET periods = jsonb_build_array(jsonb_build_object(
            'start', CASE WHEN starts_on IS NULL THEN NULL
                          ELSE to_char(starts_on, 'YYYY-MM-DD') || 'T00:00' END,
            'end', CASE WHEN ends_on IS NULL THEN NULL
                        ELSE to_char(ends_on, 'YYYY-MM-DD') || 'T23:59' END))
        WHERE starts_on IS NOT NULL OR ends_on IS NOT NULL
        """
    )
    # A one-time allowance becomes specific dates and times: its day at each of its times.
    op.execute(
        """
        UPDATE allowances SET schedule = (schedule - 'on') || jsonb_build_object(
            'frequency', 'specific',
            'times', '[]'::jsonb,
            'moments', COALESCE((
                SELECT jsonb_agg((schedule->>'on') || 'T' || t)
                FROM jsonb_array_elements_text(schedule->'times') AS t
            ), '[]'::jsonb))
        WHERE schedule->>'frequency' = 'once'
        """
    )
    op.drop_column("allowances", "starts_on")
    op.drop_column("allowances", "ends_on")


def downgrade() -> None:
    op.add_column("allowances", sa.Column("ends_on", sa.Date(), nullable=True))
    op.add_column("allowances", sa.Column("starts_on", sa.Date(), nullable=True))
    op.drop_column("allowances", "periods")
