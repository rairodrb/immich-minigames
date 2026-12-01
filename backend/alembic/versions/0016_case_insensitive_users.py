"""case-insensitive email and username

Emails are stored lowercased from now on (the API normalizes them before they reach the service),
so the existing `users_email_key` unique constraint already makes `Foo@x.com`/`foo@x.com` one
account - this migration only lowercases what's already there. Usernames keep the casing their
owner chose for display, so their uniqueness moves from the plain column to `lower(username)`:
`Admin` and `admin` can no longer coexist.

Aborts, changing nothing, if existing rows already collide case-insensitively - which account
should win is a human decision (rename/merge one of them by hand, then rerun).

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-30

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0016"
down_revision: Union[str, Sequence[str], None] = "0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SCHEMA = "minigames"


def _collisions(column: str) -> list[str]:
    rows = op.get_bind().execute(
        sa.text(
            f"SELECT string_agg({column}, ', ' ORDER BY {column}) FROM {_SCHEMA}.users "
            f"GROUP BY lower({column}) HAVING count(*) > 1"
        )
    )
    return [row[0] for row in rows]


def upgrade() -> None:
    problems = [f"emails [{group}]" for group in _collisions("email")]
    problems += [f"usernames [{group}]" for group in _collisions("username")]
    if problems:
        raise RuntimeError(
            "Accounts that differ only in letter case must be resolved by hand before upgrading "
            "(rename or delete one of each group in the minigames.users table): " + "; ".join(problems)
        )

    op.execute(f"UPDATE {_SCHEMA}.users SET email = lower(email) WHERE email <> lower(email)")
    # Postgres' default name for 0001's UniqueConstraint("username") - and for a legacy install's
    # create_all() too. IF EXISTS: if it was ever named differently, keeping it is harmless (it's
    # strictly weaker than the new index).
    op.execute(f"ALTER TABLE {_SCHEMA}.users DROP CONSTRAINT IF EXISTS users_username_key")
    op.create_index("uq_users_username_lower", "users", [sa.text("lower(username)")], unique=True, schema=_SCHEMA)


def downgrade() -> None:
    # Emails stay lowercased - the original casing isn't recoverable, and nothing depends on it.
    op.drop_index("uq_users_username_lower", table_name="users", schema=_SCHEMA)
    op.create_unique_constraint("users_username_key", "users", ["username"], schema=_SCHEMA)
