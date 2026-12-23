"""Game routes: create/load/play a game, plus the per-account records, recent games and
leaderboards built from them. Mounted by api/api.py."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError

from api.auth_api import get_current_user
from api.deps import get_games_service, get_scores_service
from api.dto.common import (
    CreateGameIn,
    CurrentGameOut,
    GameOut,
    PlayRoundIn,
    PlayRoundOut,
    RecentGamesOut,
    parse_guess,
)
from api.dto.leaderboard import LeaderboardOut, LeaderboardWindow
from api.dto.records import GameRecordsOut
from api.rate_limit import GAME_ACTION_LIMIT, limiter
from persistence.users import UserModel
from services.games_service import GamesService
from services.scores_service import ScoresService

router = APIRouter()


@router.post("/games", response_model=GameOut, status_code=201)
@limiter.limit(GAME_ACTION_LIMIT)
def create_game(
    request: Request,
    body: CreateGameIn,
    user: Annotated[UserModel, Depends(get_current_user)],
    games_service: Annotated[GamesService, Depends(get_games_service)],
) -> GameOut:
    game = games_service.create_game(game_type=body.type, mode=body.mode, user_id=user.id)
    return GameOut.from_game(game)


@router.get("/games/records", response_model=GameRecordsOut)
def get_game_records(
    user: Annotated[UserModel, Depends(get_current_user)],
    scores_service: Annotated[ScoresService, Depends(get_scores_service)],
) -> GameRecordsOut:
    records = scores_service.get_personal_records(user.id)
    return GameRecordsOut.from_records(records)


@router.get("/games/current", response_model=CurrentGameOut)
def get_current_game(
    game_type: str,
    mode: str,
    user: Annotated[UserModel, Depends(get_current_user)],
    games_service: Annotated[GamesService, Depends(get_games_service)],
) -> CurrentGameOut:
    # Idle-screen "Continuar" lookup. Declared before GET /games/{game_id} (same
    # reason /games/records already is): a static path must precede a {game_id}: UUID catch-all or
    # it 422s trying to parse "current" as a UUID.
    game = games_service.get_current_game(game_type, mode, user.id)
    return CurrentGameOut.from_game(game)


@router.get("/games/recent", response_model=RecentGamesOut)
def get_recent_games(
    user: Annotated[UserModel, Depends(get_current_user)],
    scores_service: Annotated[ScoresService, Depends(get_scores_service)],
) -> RecentGamesOut:
    # "Ver juegos" profile modal - login required (unlike get_current_game above): there's no
    # anonymous equivalent of a persistent game history to look up.
    games = scores_service.get_recent_games(user.id)
    return RecentGamesOut.from_recent_games(games)


@router.get("/games/{game_type}/{mode}/leaderboard", response_model=LeaderboardOut)
def get_leaderboard(
    game_type: str,
    mode: str,
    scores_service: Annotated[ScoresService, Depends(get_scores_service)],
    window: LeaderboardWindow = "all",
) -> LeaderboardOut:
    # No auth dependency of its own, but the default-deny middleware now requires a session for
    # every route regardless - this route just never needed one on top of that.
    entries = scores_service.get_leaderboard(game_type, mode, window)
    return LeaderboardOut.from_entries(window, entries)


@router.get("/games/{game_id}", response_model=GameOut)
def get_game(
    game_id: UUID,
    user: Annotated[UserModel, Depends(get_current_user)],
    games_service: Annotated[GamesService, Depends(get_games_service)],
) -> GameOut:
    game = games_service.get_game(game_id, user)
    return GameOut.from_game(game)


@router.post("/games/{game_id}/rounds/{round_id}", response_model=PlayRoundOut)
@limiter.limit(GAME_ACTION_LIMIT)
def play_round(
    request: Request,
    game_id: UUID,
    round_id: UUID,
    body: Annotated[PlayRoundIn, Body()],
    user: Annotated[UserModel, Depends(get_current_user)],
    games_service: Annotated[GamesService, Depends(get_games_service)],
) -> PlayRoundOut:
    # game_id already fixes this round's game/mode - looked up first so the guess body only ever
    # needs to hold the guess itself, not also restate a game_type the client could get wrong.
    existing_game = games_service.load_for_play(game_id, user)
    try:
        guess = parse_guess(existing_game.current_round, body)
    except ValidationError as exc:
        # include_context=False - a custom `raise ValueError(...)` inside a guess schema's own
        # validator (TimelinePlayRoundIn's board-length check) otherwise leaves the raw exception
        # object in errors()[i]["ctx"]["error"], which isn't JSON-serializable and 500s the response
        # instead of returning this 422. jsonable_encoder for the same reason: "input" echoes the
        # already-parsed guess, which can hold a date.
        raise HTTPException(status_code=422, detail=jsonable_encoder(exc.errors(include_context=False))) from exc

    game = games_service.play_loaded_round(existing_game, round_id, guess)
    answered_round = next(r for r in game.rounds if r.id == round_id)
    return PlayRoundOut.from_answered(game, answered_round)
