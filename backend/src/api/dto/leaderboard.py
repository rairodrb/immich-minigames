"""Leaderboard DTOs (see ScoresService.get_leaderboard) plus the daily-challenge
leaderboard (see ScoresService.get_daily_leaderboard)."""

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from games.daily import DailyAnswer
from services.scores_service import DailyLeaderboardEntry, LeaderboardEntry

LeaderboardWindow = Literal["all", "weekly", "daily"]


class LeaderboardEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    rank: int
    username: str | None  # None for a deleted account
    skin_person_id: UUID | None
    best_score: int


class LeaderboardOut(BaseModel):
    window: LeaderboardWindow
    entries: list[LeaderboardEntryOut]

    @classmethod
    def from_entries(cls, window: LeaderboardWindow, entries: list[LeaderboardEntry]) -> "LeaderboardOut":
        return cls(window=window, entries=[LeaderboardEntryOut.model_validate(e) for e in entries])


class DailyLeaderboardEntryOut(LeaderboardEntryOut):
    # None on any date other than today - see ScoresService.DailyLeaderboardEntry.
    streak: int | None
    # GET /games/{game_id} shows how they played - None until the account asking has finished this
    # daily too.
    game_id: UUID | None


class DailyAnswerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: Literal["person", "album"]
    id: UUID
    name: str


class DailyLeaderboardOut(BaseModel):
    date: date
    # The app's current day (src/clock.py), whatever `date` was asked for - the client can't derive
    # it from its own clock, which may sit in another zone than the server's daily reset.
    today: date
    entries: list[DailyLeaderboardEntryOut]
    # Only for the modes with one mystery target a day, and never while it would spoil it for the
    # account asking - see ScoresService.get_daily_answer.
    answer: DailyAnswerOut | None

    @classmethod
    def from_entries(
        cls, challenge_date: date, today: date, entries: list[DailyLeaderboardEntry], answer: DailyAnswer | None
    ) -> "DailyLeaderboardOut":
        return cls(
            date=challenge_date,
            today=today,
            entries=[DailyLeaderboardEntryOut.model_validate(e) for e in entries],
            answer=DailyAnswerOut.model_validate(answer) if answer is not None else None,
        )
