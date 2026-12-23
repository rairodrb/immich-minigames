"""every timestamp column becomes timestamptz

The app's own tables mixed plain `timestamp` and `timestamptz` (some migrations declared a zone,
create_all-era tables didn't). A plain timestamp is read in whatever zone the writer/reader
assumes, which is how the daily leaderboard came to reset at a different hour than the daily
challenge. Existing values are interpreted as UTC - what the code always assumed, and what the
app's DB sessions are pinned to.

Converts only the columns that are still `timestamp without time zone`, found from
information_schema rather than listed by hand, so an install whose history created some of them
with a zone already is handled the same.

Revision ID: 0018
Revises: 0017
Create Date: 2026-11-30

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0018"
down_revision: Union[str, Sequence[str], None] = "0017"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SCHEMA = "minigames"


def _columns_of_type(data_type: str) -> list[tuple[str, str]]:
    rows = op.get_bind().execute(
        sa.text(
            "SELECT table_name, column_name FROM information_schema.columns "
            "WHERE table_schema = :schema AND data_type = :data_type ORDER BY table_name, column_name"
        ),
        {"schema": _SCHEMA, "data_type": data_type},
    )
    return [(row.table_name, row.column_name) for row in rows]


def _convert(data_type: str, target: str) -> None:
    for table, column in _columns_of_type(data_type):
        op.execute(
            f'ALTER TABLE {_SCHEMA}."{table}" ALTER COLUMN "{column}" TYPE {target} '
            f"""USING "{column}" AT TIME ZONE 'UTC'"""
        )


def upgrade() -> None:
    _convert("timestamp without time zone", "timestamptz")


def downgrade() -> None:
    # Back to UTC wall-clock values - including columns that were timestamptz before 0018, which
    # don't need to be: the code before this revision handled both.
    _convert("timestamp with time zone", "timestamp")
