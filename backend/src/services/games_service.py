"""Games service - creates/loads/plays live games (create_game, get_game, get_current_game,
play_round/play_loaded_round). Daily-challenge attempts live in services/daily/games_service.py,
and score/history reporting in services/scores_service.py - all three sit on top of
persistence/games_repository.py's GameRepository (queries/mutations on GameModel/RoundModel) and
services/game_factory.py's GameFactory (registry -> kwargs -> BaseGame), so none of the three
re-implements the other's persistence glue.

The (game_type, mode) -> game/round-class registry lives in games/registry.py, not here. Every
exception this service raises (NotEnoughContentError, GameNotFoundError, and the rest) lives in
services/errors.py rather than being defined here, so catching one doesn't mean importing this
whole service.
"""

from typing import Any
from uuid import UUID, uuid4

from games.base import BaseGame
from games.registry import GAMES
from persistence.games import GameModel
from persistence.games_repository import GameRepository
from persistence.users import UserModel
from services.errors import (
    GameNotFoundError,
    GameOwnershipError,
    RoundNotPendingError,
    UnsupportedGameError,
)
from services.game_factory import GameFactory


class GamesService:
    def __init__(self, repository: GameRepository, factory: GameFactory) -> None:
        self._repository = repository
        self._factory = factory

    def create_game(self, game_type: str, mode: str, user_id: UUID) -> BaseGame:
        spec = GAMES.get((game_type, mode))
        if spec is None:
            raise UnsupportedGameError(f"unsupported game/mode: {game_type}/{mode}")

        game = self._factory.build(spec, game_type, mode, game_id=uuid4())
        # Enforces "at most one active game per (player, mode)" server-side, so the frontend's
        # "Nuevo juego" button needs no separate abandon step: it's the same createGame call
        # "Jugar" always made, and this stays one atomic commit with save_new below.
        self._repository.abandon_active(game_type, mode, user_id)
        self._repository.save_new(game, user_id=user_id)
        return game

    def get_game(self, game_id: UUID, user: UserModel) -> BaseGame:
        """A game to show, not to play - no row lock, no reports query (see GameFactory.from_row's
        for_play). Playing one goes through load_for_play instead. Also shows someone else's
        finished daily, to a user who has finished that same challenge: there's nothing left in it
        to spoil."""
        game_row = self._repository.get(game_id)
        if game_row is None or not self._can_watch(game_row, user):
            game_row = _owned(game_row, game_id, user)
        return self._factory.from_row(game_row, for_play=False)

    def _can_watch(self, game_row: GameModel, user: UserModel) -> bool:
        return (
            game_row.finished
            and game_row.daily_challenge_id is not None
            and self._repository.has_finished_challenge(game_row.daily_challenge_id, user.id)
        )

    def get_current_game(self, game_type: str, mode: str, user_id: UUID) -> BaseGame | None:
        """Idle-screen "Continuar" lookup."""
        if (game_type, mode) not in GAMES:
            raise UnsupportedGameError(f"unsupported game/mode: {game_type}/{mode}")
        game_row = self._repository.get_active(game_type, mode, user_id)
        # Only ever serialized - "Continuar" then plays it through POST .../rounds, which reloads
        # it with load_for_play.
        return self._factory.from_row(game_row, for_play=False) if game_row is not None else None

    def play_round(self, game_id: UUID, user: UserModel, round_id: UUID, guess: Any) -> BaseGame:
        """Plays the given round and returns the game with its updated state (the answered round
        is still in game.rounds, and game.current_round is the new pending round, if any)."""
        game = self.load_for_play(game_id, user)
        return self.play_loaded_round(game, round_id, guess)

    def play_loaded_round(self, game: BaseGame, round_id: UUID, guess: Any) -> BaseGame:
        """Same as play_round but on an already-loaded game (one just returned by load_for_play),
        avoiding a second DB read and rebuilding every round via from_payload a second time."""
        if game.finished or game.current_round.id != round_id:
            raise RoundNotPendingError(f"round {round_id} is not the current pending round of game {game.id}")

        answered_round = game.current_round
        # A create_next_round() that runs out of content (has_next_round() having said otherwise)
        # raises NotEnoughContentError straight from the game - a backstop, no game takes this
        # path today - and it reaches the client as the same 422 a failed start() does.
        game.play_round(guess)
        self._repository.save_played_round(game, answered_round)
        return game

    def load_for_play(self, game_id: UUID, user: UserModel) -> BaseGame:
        """The game row locked FOR UPDATE until this request's transaction ends, rebuilt with
        everything playing a round needs - the only load play_loaded_round accepts."""
        game_row = _owned(self._repository.get_for_update(game_id), game_id, user)
        # An abandoned game is over even though it never finished - a stale tab must not be able
        # to keep playing it, or it would end up finished and abandoned at once and count towards
        # records/leaderboards.
        if game_row.abandoned:
            raise RoundNotPendingError(f"game {game_id} was abandoned")
        return self._factory.from_row(game_row)


def _owned(game_row: GameModel | None, game_id: UUID, user: UserModel) -> GameModel:
    if game_row is None:
        raise GameNotFoundError(f"game {game_id} not found")
    if user.id != game_row.user_id:
        raise GameOwnershipError(f"game {game_id} does not belong to this user")
    return game_row
