"""Daily-game player-facing status DTOs (see services/daily/games_service.py's
DailyGamesService.get_daily_status/create_daily_game). Admin config DTOs live in api/dto/admin.py;
the leaderboard DTO lives in api/dto/leaderboard.py."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from services.daily.status import DailyModeStatus

DailyModeStatusValue = Literal["not_played", "in_progress", "finished"]


class DailyModeStatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    game_type: str
    mode: str
    status: DailyModeStatusValue
    game_id: UUID | None
    score: int | None


class DailyStatusOut(BaseModel):
    # ISO datetimes (server time) - the frontend's countdown ticks off the offset
    # between these two rather than trusting its own clock alone.
    resets_at: datetime
    server_now: datetime
    modes: list[DailyModeStatusOut]
    # Consecutive days with at least one daily finished, in any mode. Still counts yesterday's streak
    # while today has none finished yet; 0 when there is no streak alive.
    streak: int

    @classmethod
    def from_statuses(
        cls, resets_at: datetime, server_now: datetime, statuses: list[DailyModeStatus], streak: int
    ) -> "DailyStatusOut":
        return cls(
            resets_at=resets_at,
            server_now=server_now,
            modes=[DailyModeStatusOut.model_validate(s) for s in statuses],
            streak=streak,
        )
