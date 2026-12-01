"""The caller's status for every daily mode enabled today - the `GET /daily` menu listing and the
notification scheduler's input. A read: it never generates a challenge, so it only needs the
repository and the daily settings, not the game-building stack DailyGamesService carries."""

from dataclasses import dataclass
from datetime import date
from typing import Literal
from uuid import UUID

import clock
from persistence.games_repository import GameRepository
from services.daily.settings import DailySettingsService


@dataclass(frozen=True)
class DailyModeStatus:
    """One entry of the `GET /daily` menu listing - the caller's status for one enabled daily mode,
    without generating a challenge just to list it (see get_daily_status below)."""

    game_type: str
    mode: str
    status: Literal["not_played", "in_progress", "finished"]
    game_id: UUID | None
    score: int | None


def get_daily_status(
    repository: GameRepository,
    daily_settings_service: DailySettingsService,
    user_id: UUID,
    today: date | None = None,
) -> list[DailyModeStatus]:
    """Every enabled mode's status for the caller, without generating a challenge just to list
    it (a mode nobody's played yet today simply has no challenge row, and reads as
    "not_played")."""
    today = today or clock.today()
    enabled_modes = daily_settings_service.list_enabled()
    if not enabled_modes:
        return []

    # Two queries total (today's challenges for every enabled mode, then the caller's games for
    # those challenges) rather than two per mode - same results, keyed back to each mode below.
    challenge_by_mode = repository.challenges_for_date(today, enabled_modes)
    game_by_challenge_id = (
        repository.games_for_challenges([c.id for c in challenge_by_mode.values()], user_id)
        if challenge_by_mode
        else {}
    )

    statuses = []
    for game_type, mode in enabled_modes:
        challenge = challenge_by_mode.get((game_type, mode))
        game_row = game_by_challenge_id.get(challenge.id) if challenge is not None else None
        if game_row is None:
            statuses.append(DailyModeStatus(game_type, mode, "not_played", None, None))
        elif game_row.finished:
            statuses.append(DailyModeStatus(game_type, mode, "finished", game_row.id, game_row.score))
        else:
            statuses.append(DailyModeStatus(game_type, mode, "in_progress", game_row.id, None))
    return statuses
