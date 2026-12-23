"""Geoguessr and Dateguessr become modes of one game, Guessr

They were stored as two games with one mode each. Everything keyed by (game_type, mode) follows:
games (and with them records, streaks and leaderboards), daily challenges, daily rotation, admin
settings, and the streaks listed in the notification history. Rounds don't store either and their
payloads are unchanged, so games in progress go on as they were.

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-22

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0021"
down_revision: Union[str, Sequence[str], None] = "0020"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_SCHEMA = "minigames"
_TABLES = ("games", "daily_challenges", "daily_configs", "game_settings")
# (old game_type, old mode, new game_type, new mode)
_RENAMES = (
    ("geoguessr", "distanceBetweenGuess", "guessr", "geoguessr"),
    ("dateguessr", "daysToDate", "guessr", "dateguessr"),
)


def _rename(from_type: str, from_mode: str, to_type: str, to_mode: str) -> None:
    params = {"from_type": from_type, "from_mode": from_mode, "to_type": to_type, "to_mode": to_mode}
    connection = op.get_bind()
    for table in _TABLES:
        connection.execute(
            sa.text(
                f"UPDATE {_SCHEMA}.{table} SET game_type = :to_type, mode = :to_mode "
                "WHERE game_type = :from_type AND mode = :from_mode"
            ),
            params,
        )
    connection.execute(
        sa.text(
            f"""
            UPDATE {_SCHEMA}.notifications SET details = jsonb_set(details, '{{streaks}}', (
                SELECT jsonb_agg(
                    CASE WHEN streak ->> 'game_type' = :from_type AND streak ->> 'mode' = :from_mode
                    THEN streak || jsonb_build_object(
                        'game_type', CAST(:to_type AS text), 'mode', CAST(:to_mode AS text)
                    )
                    ELSE streak END
                    ORDER BY position
                )
                FROM jsonb_array_elements(details -> 'streaks') WITH ORDINALITY AS s(streak, position)
            ))
            WHERE details -> 'streaks' @> jsonb_build_array(jsonb_build_object(
                'game_type', CAST(:from_type AS text), 'mode', CAST(:from_mode AS text)
            ))
            """
        ),
        params,
    )


def upgrade() -> None:
    for from_type, from_mode, to_type, to_mode in _RENAMES:
        _rename(from_type, from_mode, to_type, to_mode)


def downgrade() -> None:
    for to_type, to_mode, from_type, from_mode in _RENAMES:
        _rename(from_type, from_mode, to_type, to_mode)
