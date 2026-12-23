"""Daily-challenge attempts - create_daily_game (the player's one attempt at today's challenge) and
get_daily_status (the `GET /daily` menu listing). Challenge *generation* itself is
services/daily/challenge_service.py's job; this module only turns an already-generated challenge
into a specific player's played GameModel row, via the same persistence/games_repository.py and
services/game_factory.py glue services/games_service.py uses for live games.
"""

from datetime import date, timedelta
from uuid import UUID, uuid4

from sqlalchemy.exc import IntegrityError

import clock
from games.base import BaseGame
from games.registry import GAMES
from persistence.games_repository import GameRepository
from services.daily.challenge_service import DailyChallengeService
from services.daily.settings import DailySettingsService
from services.daily.status import DailyModeStatus, get_daily_status
from services.errors import DailyAlreadyPlayedError, DailyNotEnabledError, UnsupportedGameError
from services.game_factory import GameFactory


class DailyGamesService:
    def __init__(
        self,
        repository: GameRepository,
        factory: GameFactory,
        daily_settings_service: DailySettingsService,
        daily_challenge_service: DailyChallengeService,
    ) -> None:
        self._repository = repository
        self._factory = factory
        self._daily_settings_service = daily_settings_service
        self._daily_challenge_service = daily_challenge_service

    def create_daily_game(self, game_type: str, mode: str, user_id: UUID, today: date | None = None) -> BaseGame:
        """Creates (and consumes) the caller's single daily attempt for today's challenge of this
        (game_type, mode). Never abandons a normal game of the same mode, nor a previous daily one
        - a challenge only ever gets one game per player at all, enforced below + by the DB's
        partial unique indexes. `today` is only ever overridden by tests; real callers always mean
        the app's actual today (src/clock.py)."""
        if (game_type, mode) not in GAMES:
            raise UnsupportedGameError(f"unsupported game/mode: {game_type}/{mode}")
        if not self._daily_settings_service.is_enabled(game_type, mode):
            raise DailyNotEnabledError(f"{game_type}/{mode} is not enabled for the daily rotation")

        challenge = self._daily_challenge_service.get_or_create_challenge(today or clock.today(), game_type, mode)

        if self._repository.has_played_challenge(challenge.id, user_id):
            raise DailyAlreadyPlayedError(f"already played today's {game_type}/{mode} challenge")

        game = self._factory.build_daily(game_type, mode, challenge, game_id=uuid4())

        try:
            self._repository.save_new(game, user_id=user_id, daily_challenge_id=challenge.id)
        except IntegrityError as exc:
            # Backstop against the race two simultaneous requests (e.g. two tabs) could hit - the
            # pre-check above already covers the common case, this covers the window between it and
            # the commit (see the partial unique indexes on persistence/games.py's GameModel).
            self._repository.rollback()
            raise DailyAlreadyPlayedError(f"already played today's {game_type}/{mode} challenge") from exc
        return game

    def get_daily_status(self, user_id: UUID, today: date | None = None) -> list[DailyModeStatus]:
        return get_daily_status(self._repository, self._daily_settings_service, user_id, today)

    def get_streaks(self, user_id: UUID, statuses: list[DailyModeStatus], today: date) -> dict[tuple[str, str], int]:
        """Consecutive days each listed mode has been finished - the menu's badges. Counts through
        yesterday while today's is still pending: that streak is alive until the day ends, it just
        hasn't grown."""
        through_yesterday = self._repository.daily_streaks_by_mode([user_id], today - timedelta(days=1))
        return {
            (s.game_type, s.mode): through_yesterday.get((user_id, s.game_type, s.mode), 0) + (s.status == "finished")
            for s in statuses
        }
