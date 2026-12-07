"""invite codes: codes anyone can use to join a market and get a gift (decision 0032)

Revision ID: 5e2b8c1d9a47
Revises: c4a9e1f3b7d2
Create Date: 2026-12-07 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "5e2b8c1d9a47"
down_revision: str | None = "c4a9e1f3b7d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "invite_codes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("market_id", sa.Integer(), nullable=False),
        sa.Column("creator_membership_id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=8), nullable=False),
        sa.Column("message", sa.String(length=500), server_default="", nullable=False),
        sa.Column("gift", sa.BigInteger(), nullable=False),
        sa.Column("uses", sa.Integer(), nullable=False),
        sa.Column("uses_left", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="active", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("gift >= 0", name="code_gift_not_negative"),
        sa.CheckConstraint("uses_left >= 0 AND uses_left <= uses", name="code_uses_left_in_range"),
        sa.ForeignKeyConstraint(["creator_membership_id"], ["memberships.id"]),
        sa.ForeignKeyConstraint(["market_id"], ["markets.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index(
        op.f("ix_invite_codes_creator_membership_id"),
        "invite_codes",
        ["creator_membership_id"],
        unique=False,
    )
    op.create_index(op.f("ix_invite_codes_market_id"), "invite_codes", ["market_id"], unique=False)
    op.create_table(
        "invite_code_uses",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("code_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column(
            "used_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(["code_id"], ["invite_codes.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code_id", "user_id", name="one_use_per_person"),
    )
    op.create_index(
        op.f("ix_invite_code_uses_code_id"), "invite_code_uses", ["code_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_invite_code_uses_code_id"), table_name="invite_code_uses")
    op.drop_table("invite_code_uses")
    op.drop_index(op.f("ix_invite_codes_market_id"), table_name="invite_codes")
    op.drop_index(op.f("ix_invite_codes_creator_membership_id"), table_name="invite_codes")
    op.drop_table("invite_codes")
