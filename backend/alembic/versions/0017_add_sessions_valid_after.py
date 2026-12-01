"""add users.sessions_valid_after

Session revocation cutoff: services/auth_service.py rejects any JWT whose `iat` predates it. Set by
"log out everywhere" and by every password change/reset - so it replaces password_changed_at as
the thing get_user_from_token compares against (password_changed_at stays, as the record of when
the password itself last changed). Backfilled from password_changed_at so sessions already revoked
by a past password change stay revoked.

Revision ID: 0017
Revises: 0016
Create Date: 2026-11-30

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0017"
down_revision: Union[str, Sequence[str], None] = "0016"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SCHEMA = "minigames"


def upgrade() -> None:
    op.add_column(
        "users", sa.Column("sessions_valid_after", sa.DateTime(timezone=True), nullable=True), schema=_SCHEMA
    )
    op.execute(f"UPDATE {_SCHEMA}.users SET sessions_valid_after = password_changed_at")


def downgrade() -> None:
    op.drop_column("users", "sessions_valid_after", schema=_SCHEMA)
