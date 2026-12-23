"""Daily-game player-facing status DTOs (see services/daily/games_service.py's
DailyGamesService.get_daily_status/create_daily_game). Admin config DTOs live in api/dto/admin.py;
the leaderboard DTO lives in api/dto/leaderboard.py."""

from dataclasses import asdict
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from services.daily.status import DailyModeStatus

DailyModeStatusValue = Literal["not_played", "in_progress", "finished"]


class DailyModeStatusOut(BaseModel):
    game_type: str
    mode: str
    status: DailyModeStatusValue
    game_id: UUID | None
    score: int | None
    # Consecutive days this account has finished this daily. Still counts yesterday's streak while
    # today's is pending; 0 when there is no streak alive.
    streak: int


class DailyStatusOut(BaseModel):
    # ISO datetimes (server time) - the frontend's countdown ticks off the offset
    # between these two rather than trusting its own clock alone.
    resets_at: datetime
    server_now: datetime
    modes: list[DailyModeStatusOut]

    @classmethod
    def from_statuses(
        cls,
        resets_at: datetime,
        server_now: datetime,
        statuses: list[DailyModeStatus],
        streaks: dict[tuple[str, str], int],
    ) -> "DailyStatusOut":
        return cls(
            resets_at=resets_at,
            server_now=server_now,
            modes=[DailyModeStatusOut(**asdict(s), streak=streaks[s.game_type, s.mode]) for s in statuses],
        )
