"""accounts an admin deleted

Deleting an account keeps its row (its games point at it, and past leaderboards need them) with the
personal data wiped - see services/account_deletion.py. This column marks those rows.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-22

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0019"
down_revision: Union[str, Sequence[str], None] = "0018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SCHEMA = "minigames"


def upgrade() -> None:
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True), schema=_SCHEMA)


def downgrade() -> None:
    op.drop_column("users", "deleted_at", schema=_SCHEMA)
