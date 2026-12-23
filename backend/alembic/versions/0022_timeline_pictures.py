"""Timeline's Arcade mode is now called Pictures

It got a sibling, Persons, and what tells them apart is what the cards are. Everything keyed by
(game_type, mode) follows, same as in 0021.

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-23

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0022"
down_revision: Union[str, Sequence[str], None] = "0021"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SCHEMA = "minigames"
_TABLES = ("games", "daily_challenges", "daily_configs", "game_settings")
_GAME_TYPE = "timeline"
_OLD_MODE = "arcade"
_NEW_MODE = "pictures"


def _rename(from_mode: str, to_mode: str) -> None:
    params = {"game_type": _GAME_TYPE, "from_mode": from_mode, "to_mode": to_mode}
    connection = op.get_bind()
    for table in _TABLES:
        connection.execute(
            sa.text(f"UPDATE {_SCHEMA}.{table} SET mode = :to_mode WHERE game_type = :game_type AND mode = :from_mode"),
            params,
        )
    connection.execute(
        sa.text(
            f"""
            UPDATE {_SCHEMA}.notifications SET details = jsonb_set(details, '{{streaks}}', (
                SELECT jsonb_agg(
                    CASE WHEN streak ->> 'game_type' = :game_type AND streak ->> 'mode' = :from_mode
                    THEN streak || jsonb_build_object('mode', CAST(:to_mode AS text))
                    ELSE streak END
                    ORDER BY position
                )
                FROM jsonb_array_elements(details -> 'streaks') WITH ORDINALITY AS s(streak, position)
            ))
            WHERE details -> 'streaks' @> jsonb_build_array(jsonb_build_object(
                'game_type', CAST(:game_type AS text), 'mode', CAST(:from_mode AS text)
            ))
            """
        ),
        params,
    )


def upgrade() -> None:
    _rename(_OLD_MODE, _NEW_MODE)


def downgrade() -> None:
    _rename(_NEW_MODE, _OLD_MODE)
