"""Service-layer exceptions shared by more than one services/*.py module - kept in their own
module (rather than living in whichever service defined them first) specifically to avoid a
circular import: services/daily_games_service.py's DailyGamesService.create_daily_game delegates
challenge generation to services/daily_challenge_service.py's DailyChallengeService, which needs to
raise the very same NotEnoughContentError services/game_factory.py already raises for a live game's
start() failures.

Also holds every game-lifecycle exception the games/daily/scores services raise (GameNotFoundError
and friends below), so a module that raises or catches one doesn't import a whole service for it.
Their HTTP status/code come from app_errors.py's bases.

NotEnoughContentError itself is defined in games/errors.py - the games raise it (the library
doesn't have enough named people/faces/located assets to start a game, fill a daily spec or play
the next round) - and is re-exported here unchanged, so the services catch exactly that and never a stray ValueError
from a real bug."""

from app_errors import ConflictError, ForbiddenError, InvalidInputError, NotFoundError
from games.errors import NotEnoughContentError

__all__ = [
    "DailyAlreadyPlayedError",
    "DailyNotEnabledError",
    "GameNotFoundError",
    "GameOwnershipError",
    "NotEnoughContentError",
    "RoundNotPendingError",
    "UnsupportedGameError",
]


class UnsupportedGameError(InvalidInputError):
    code = "unsupported_game"


class GameNotFoundError(NotFoundError):
    code = "game_not_found"


class GameOwnershipError(ForbiddenError):
    code = "game_not_owned"


class RoundNotPendingError(ConflictError):
    code = "round_not_pending"


class DailyNotEnabledError(NotFoundError):
    """Raised by create_daily_game when the (game_type, mode) isn't in today's daily rotation
    (either genuinely unsupported, or a real mode the admin hasn't enabled) - main.py maps this to
    a 404."""

    code = "daily_not_enabled"


class DailyAlreadyPlayedError(ConflictError):
    """Raised by create_daily_game when the caller already has a game for today's challenge of
    this (game_type, mode) - one attempt per day. main.py maps this to a 409."""

    code = "daily_already_played"
