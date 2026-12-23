"""Player-facing daily-game endpoints - status listing + creating today's attempt.
Admin config lives in api/admin_daily_api.py. Mounted under `/daily` by api/api.py (which is itself
mounted at `/api/v1`, so the full path is `/api/v1/daily/...`). Playing rounds reuses the existing
`POST /games/{id}/rounds/{roundId}` and `GET /games/{id}` routes unchanged - a daily game is a
normal GameModel row underneath, just one services/game_factory.py's GameFactory.from_row already
knows how to rebuild with its frozen content."""

from datetime import date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

import clock
from api.auth_api import get_current_user
from api.deps import get_daily_games_service, get_scores_service
from api.dto.common import GameOut
from api.dto.daily import DailyStatusOut
from api.dto.leaderboard import DailyLeaderboardOut
from api.rate_limit import GAME_ACTION_LIMIT, limiter
from persistence.users import UserModel
from services.daily.games_service import DailyGamesService
from services.scores_service import ScoresService

router = APIRouter(prefix="/daily", tags=["daily"])


def _resets_at(today: date) -> datetime:
    # Midnight after `today` in the app's zone (src/clock.py) - the same boundary the daily/weekly
    # leaderboard windows use. Aware, so the frontend's countdown is right across a DST change.
    return clock.start_of_day(today + timedelta(days=1))


@router.get("", response_model=DailyStatusOut)
def get_daily_status(
    user: Annotated[UserModel, Depends(get_current_user)],
    daily_games_service: Annotated[DailyGamesService, Depends(get_daily_games_service)],
) -> DailyStatusOut:
    now = clock.now()
    today = now.date()
    statuses = daily_games_service.get_daily_status(user.id, today)
    streaks = daily_games_service.get_streaks(user.id, statuses, today)
    return DailyStatusOut.from_statuses(_resets_at(today), now, statuses, streaks)


@router.post("/{game_type}/{mode}/games", response_model=GameOut, status_code=201)
@limiter.limit(GAME_ACTION_LIMIT)
def create_daily_game(
    request: Request,
    game_type: str,
    mode: str,
    user: Annotated[UserModel, Depends(get_current_user)],
    daily_games_service: Annotated[DailyGamesService, Depends(get_daily_games_service)],
) -> GameOut:
    game = daily_games_service.create_daily_game(game_type=game_type, mode=mode, user_id=user.id)
    return GameOut.from_game(game)


@router.get("/{game_type}/{mode}/leaderboard", response_model=DailyLeaderboardOut)
def get_daily_leaderboard(
    game_type: str,
    mode: str,
    user: Annotated[UserModel, Depends(get_current_user)],
    scores_service: Annotated[ScoresService, Depends(get_scores_service)],
    date_: Annotated[date | None, Query(alias="date")] = None,
) -> DailyLeaderboardOut:
    # Defaults to today; a date with no challenge for this (game_type, mode) just reads empty.
    today = clock.today()
    challenge_date = date_ or today
    entries = scores_service.get_daily_leaderboard(game_type, mode, challenge_date, viewer_id=user.id)
    answer = scores_service.get_daily_answer(game_type, mode, challenge_date, user.id)
    return DailyLeaderboardOut.from_entries(challenge_date, today, entries, answer)
