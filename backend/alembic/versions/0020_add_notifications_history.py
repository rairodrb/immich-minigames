"""each account's notification history

What the Notifications page lists: one row per notification sent, with its structured detail (who
turned how old, which albums, which streaks). Separate from notification_deliveries, which only
exists to avoid sending twice.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-22

"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0020"
down_revision: Union[str, Sequence[str], None] = "0019"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SCHEMA = "minigames"


def upgrade() -> None:
    op.create_table(
        "notifications",
        sa.Column("id", postgresql.UUID(), primary_key=True),
        sa.Column("user_id", postgresql.UUID(), sa.ForeignKey(f"{_SCHEMA}.users.id"), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("details", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        schema=_SCHEMA,
    )
    op.create_index("ix_notifications_user", "notifications", ["user_id", "created_at"], schema=_SCHEMA)


def downgrade() -> None:
    op.drop_table("notifications", schema=_SCHEMA)
