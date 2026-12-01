"""Leaderboard DTOs (see ScoresService.get_leaderboard) plus the daily-challenge
leaderboard (see ScoresService.get_daily_leaderboard)."""

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from services.scores_service import DailyLeaderboardEntry, LeaderboardEntry

LeaderboardWindow = Literal["all", "weekly", "daily"]


class LeaderboardEntryOut(BaseModel):
    rank: int
    username: str
    skin_person_id: UUID | None
    best_score: int

    @classmethod
    def from_entry(cls, entry: LeaderboardEntry) -> "LeaderboardEntryOut":
        return cls(
            rank=entry.rank,
            username=entry.username,
            skin_person_id=entry.skin_person_id,
            best_score=entry.best_score,
        )


class LeaderboardOut(BaseModel):
    window: LeaderboardWindow
    entries: list[LeaderboardEntryOut]

    @classmethod
    def from_entries(cls, window: LeaderboardWindow, entries: list[LeaderboardEntry]) -> "LeaderboardOut":
        return cls(window=window, entries=[LeaderboardEntryOut.from_entry(e) for e in entries])


class DailyLeaderboardEntryOut(LeaderboardEntryOut):
    # None on any date other than today - see ScoresService.DailyLeaderboardEntry.
    streak: int | None

    @classmethod
    def from_entry(cls, entry: DailyLeaderboardEntry) -> "DailyLeaderboardEntryOut":
        return cls(
            rank=entry.rank,
            username=entry.username,
            skin_person_id=entry.skin_person_id,
            best_score=entry.best_score,
            streak=entry.streak,
        )


class DailyLeaderboardOut(BaseModel):
    date: date
    # The app's current day (src/clock.py), whatever `date` was asked for - the client can't derive
    # it from its own clock, which may sit in another zone than the server's daily reset.
    today: date
    entries: list[DailyLeaderboardEntryOut]

    @classmethod
    def from_entries(
        cls, challenge_date: date, today: date, entries: list[DailyLeaderboardEntry]
    ) -> "DailyLeaderboardOut":
        return cls(date=challenge_date, today=today, entries=[DailyLeaderboardEntryOut.from_entry(e) for e in entries])
